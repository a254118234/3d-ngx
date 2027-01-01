"""离线运行 python3 -B scripts/test_ngx_release.py，不依赖生产服务器。"""
import fcntl
import json
import gzip
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import ngx_release as app


def files(version):
    chunk = f'assets/index-{version}.js'
    return {
        app.INDEX: f'<script type="module" src="/ngx/{chunk}"></script>'.encode(),
        chunk: version.encode() * 5200,
        app.BRIDGE: b'bridge:' + version.encode() * 5200,
        app.TWIN: b'twin-api-bridge-v3.js?_v=' + version.encode() * 5200,
        'energy-glyph-sprite.svg': b'<svg/>',
        'seed/tb-visual-seed.json': b'{}',
    }


class ReleaseTest(unittest.TestCase):
    def test_container_readiness_requires_running_and_respects_optional_healthcheck(self):
        self.assertTrue(app.container_ready_row('id running'))
        self.assertTrue(app.container_ready_row('id running healthy'))
        self.assertFalse(app.container_ready_row('id running unhealthy'))
        self.assertFalse(app.container_ready_row('id exited'))

    def test_network_retry_discards_partial_engine(self):
        failure = app.subprocess.CalledProcessError(28, "curl", output=b"partial")
        with patch.object(app.subprocess, "check_output", side_effect=[failure, b"full"]) as run, \
                patch.object(app.time, "sleep"):
            self.assertEqual(app.fetch("/ngx/" + app.TWIN), b"full")
            self.assertEqual(run.call_count, 2)
            self.assertNotIn("--retry", run.call_args.args[0])

    def test_broken_engine_never_passes_after_retries(self):
        failure = app.subprocess.CalledProcessError(18, "curl", output=b"partial")
        with patch.object(app.subprocess, "check_output", side_effect=failure) as run, \
                patch.object(app.time, "sleep"):
            with self.assertRaises(app.subprocess.CalledProcessError):
                app.fetch("/ngx/" + app.TWIN, True)
            self.assertEqual(run.call_count, 3)

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.dist = self.root / 'dist'
        self.store = self.root / '.ngx-releases'
        self.dist.mkdir()
        self.store.mkdir()
        self.old = files('old')
        self.new = files('new')
        app.publish(self.dist, self.old, self.root)
        self.model = self.dist / 'models' / 'plant.glb'
        self.model.parent.mkdir()
        self.model.write_bytes(b'protected')

    def release(self, command=b'VERIFY\n'):
        with tempfile.TemporaryDirectory(dir=self.store) as work:
            app.activate(self.dist, self.store, Path(work), self.old, self.new, 'containers',
                         io.BytesIO(command))

    def test_backend_guard_blocks_concurrent_and_unaccepted_releases(self):
        lock = self.root / '.energy-server-release.lock'
        lock.touch()
        with lock.open('r') as handle:
            with app.stable_backend(self.root):
                with self.assertRaises(BlockingIOError):
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with self.assertRaises(BlockingIOError), app.stable_backend(self.root):
                self.fail()
        (self.root / '.pending-release').touch()
        with self.assertRaises(RuntimeError), app.stable_backend(self.root):
            self.fail()

    def test_retry_only_after_verified_rollback_of_the_same_package(self):
        package = self.root / "old.zip"
        before = app.archive(package, self.old)
        saved = package.rename(self.store / f"{10**18}-{before}.zip")
        after = app.archive(self.root / "new.zip", self.new)
        (self.store / 'active.json').write_text(json.dumps({
            'sha': before, 'files': {k: app.digest(v) for k,v in self.old.items()}}))
        pending = self.store / 'pending'
        pending.write_text(before + '\n' + after)
        def retry(sha=after):
            app.confirm_restored(self.dist, self.store, sha, self.old, 'expected')
        with self.assertRaises(RuntimeError):
            retry('0'*64)
        with patch.object(app, 'verify'), patch.object(app, 'state', return_value='changed'):
            with self.assertRaises(RuntimeError):
                retry()
        self.assertTrue(pending.exists())
        with patch.object(app, 'verify') as verified, patch.object(app, 'state', return_value='expected'):
            retry()
            verified.assert_called_once()
        self.assertFalse(pending.exists())
        self.assertTrue(saved.exists())

    def test_ordered_publication_keeps_model_hash_assets_and_rollback(self):
        order = []
        def record(path, *args):
            order.append(path.name)
            atomic(path, *args)
        atomic = app.atomic
        with patch.object(app, 'verify') as checks, patch.object(app, 'atomic', record):
            self.release()
        self.assertEqual(checks.call_count, 4)
        self.assertLess(order.index(app.BRIDGE), order.index(app.TWIN))
        self.assertLess(order.index(app.TWIN), order.index(app.INDEX))
        self.assertEqual(app.previous_files(self.dist, self.store), self.new)
        self.assertTrue((self.dist / 'assets/index-old.js').exists())
        self.assertEqual(self.model.read_bytes(), b'protected')
        package, = self.store.glob('*.zip')
        self.assertEqual(app.unpack(package, app.HISTORY.fullmatch(package.name)[2]), self.old)

    def test_pending_failure_and_disconnect_restore(self):
        for command in (b'ROLLBACK\n', b'', b'YES\n'):
            with patch.object(app, 'verify'), patch.object(app, 'rotate') as rotate:
                with self.assertRaisesRegex(RuntimeError, '未通过页面验收'):
                    self.release(command)
                rotate.assert_not_called()
            self.assertEqual(app.read_tree(self.dist, self.old, True), self.old)
            self.assertFalse((self.store / 'pending').exists())

    def test_failure_during_swap_recovers_gzip(self):
        atomic = app.atomic
        fail = [True]
        def crash(path, *args):
            if path.name == app.TWIN and fail[0]:
                fail[0] = False
                raise RuntimeError('模拟切换失败')
            atomic(path, *args)
        with patch.object(app, 'verify'), patch.object(app, 'atomic', crash):
            with self.assertRaisesRegex(RuntimeError, '模拟切换失败'):
                self.release()
        self.assertEqual(app.read_tree(self.dist, self.old, True), self.old)

    def test_managed_rotation_excludes_live_and_unknown(self):
        snapshots = []
        for n, version in enumerate(('one', 'live', 'two', 'three')):
            tmp = self.root / 'write.zip'
            sha = app.archive(tmp, files(version))
            snapshots.append(sha)
            tmp.rename(self.store / f'{10**18+n}-{sha}.zip')
            if n == 1:
                self.assertFalse(app.plan(self.store, sha)[1])
        keep, remove = app.plan(self.store, snapshots[1])
        self.assertEqual([app.HISTORY.fullmatch(p.name)[2] for p in keep], snapshots[3:1:-1])
        self.assertEqual(len(remove), 2)
        (self.store / 'custom.zip').write_bytes(b'unknown')
        with self.assertRaises(RuntimeError):
            app.plan(self.store, snapshots[1])

    def test_refuses_symlink_and_unsafe_package_and_corrupted_gzip(self):
        self.assertFalse(app.allowed('assets/../../root.js'))
        self.assertFalse(app.allowed('models/protected.js'))
        self.assertFalse(app.allowed('sites/private.json'))
        outside = self.root / 'target'
        outside.write_bytes(b'keep')
        (self.dist / 'seed' / 'alias.json').symlink_to(outside)
        with self.assertRaises(RuntimeError):
            app.publish(self.dist, {**self.new, 'seed/alias.json': b'edit'}, self.root)
        self.assertEqual(outside.read_bytes(), b'keep')
        (self.dist / (app.TWIN + '.gz')).write_bytes(gzip.compress(b'wrong'))
        with self.assertRaisesRegex(RuntimeError, '预压缩'):
            app.read_tree(self.dist, self.old, True)

    def test_compressed_response_checked(self):
        def fetch(path, compressed=False):
            if path.endswith('/health'):
                return b'{"status":"UP","mqttReady":true}'
            key = path[5:] or app.INDEX
            return b'wrong' if compressed and key == app.TWIN else self.old[key]
        with patch.object(app, 'state', return_value='ok'), patch.object(app, 'fetch', fetch):
            with self.assertRaisesRegex(RuntimeError, '压缩资源'):
                app.verify(self.dist, self.old, 'ok')


if __name__ == '__main__':
    unittest.main()
