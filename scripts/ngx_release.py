"""受管 /ngx/ 静态发版。标准入口为 node scripts/deploy-ngx.mjs --apply。
在 SSH 进程中持有排他锁直到浏览器验收。回滚包只含本组件原文件，预压缩副本随包重建。
"""
from contextlib import contextmanager
import fcntl
import gzip
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

ROOT = Path('/opt/demo-app/3d-ngx')
ORIGIN = 'https://www.nyws.site'
HOST = 'ubuntu@43.143.117.44'
INDEX = 'index.html'
TWIN = 'twin-visual-v3.html'
BRIDGE = 'twin-api-bridge-v3.js'
PAGES = {INDEX, TWIN, BRIDGE, 'energy-glyph-sprite.svg'}
FOLDERS = ('assets', 'seed', 'dictionaries', 'vendor')
SHA = re.compile(r'[a-f0-9]{64}')
HISTORY = re.compile(r'(\d{19})-([a-f0-9]{64})\.zip')
LIMIT = 100 << 20


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def regular(path):
    mode = path.lstat()
    check(path.resolve() == path and stat.S_ISREG(mode.st_mode) and mode.st_nlink == 1,
          f'拒绝特殊文件或链接 {path}')
    return mode.st_dev, mode.st_ino, mode.st_size, mode.st_mtime_ns, mode.st_ctime_ns


def allowed(name):
    if name in PAGES:
        return True
    return bool(re.fullmatch(r'(assets|seed|dictionaries|vendor)/[A-Za-z0-9_][A-Za-z0-9_+.-]*\.(js|css|json|svg|woff2?|wasm|png|webp)', name))


def entry(files):
    check(PAGES <= files.keys(), '关键静态文件不全')
    # COS 加速构建会把入口依赖写成绝对地址，发布包校验仍需提取其中的
    # /ngx/assets 相对路径，不能只匹配站内相对 URL。
    refs = re.findall(rb'["\'](?:https?://[^/"\']+)?/ngx/(assets/[^"\']+)["\']', files[INDEX])
    check(refs and all(r.decode() in files for r in refs), '入口存在未包含在包中的静态依赖')
    mains = [r.decode() for r in refs if re.fullmatch(rb'assets/index-[\w-]+\.js', r)]
    check(len(mains) == 1, '未找到唯一的 /ngx/assets/index-*.js')
    check(b'twin-api-bridge-v3.js?_v=' in files[TWIN], '引擎桥接版本缺失')
    return mains[0]


def names_in(dist):
    names = set(PAGES)
    for group in FOLDERS:
        folder = dist / group
        check(folder.resolve() == folder, '资源目录不能是链接')
        if folder.exists():
            for p in folder.iterdir():
                if p.name == '.DS_Store' or p.suffix == '.gz':
                    continue
                name = p.relative_to(dist).as_posix()
                check(allowed(name), f'存在未识别的静态文件 {name}')
                names.add(name)
    return names


def read_tree(dist, names, compressed=False):
    files = {}
    check(dist.resolve() == dist, '静态发布目录异常')
    for name in names:
        check(allowed(name), '清单包含越界文件')
        path = dist / name
        before = regular(path)
        data = path.read_bytes()
        check(data and regular(path) == before, f'文件为空或已变化 {name}')
        gz = dist / (name + '.gz')
        if compressed and os.path.lexists(gz):
            regular(gz)
            check(gzip.decompress(gz.read_bytes()) == data, f'预压缩资源已过期 {name}')
        files[name] = data
    entry(files)
    return files


def archive(path, files):
    # 固定 ZIP 元数据，物料一致时摘要一致。
    with zipfile.ZipFile(path, 'x') as out:
        for name in sorted(files):
            out.writestr(zipfile.ZipInfo(name), files[name], compress_type=zipfile.ZIP_DEFLATED)
    sha = digest(path.read_bytes())
    check(unpack(path, sha) == files, '回滚包不完整')
    return sha


def unpack(path, sha):
    before = regular(path)
    check(before[2] < LIMIT and digest(path.read_bytes()) == sha, f'发布包摘要不匹配 {path}')
    with zipfile.ZipFile(path) as src:
        names = src.namelist()
        check(len(names) == len(set(names)) and all(allowed(n) for n in names), '发布包文件路径异常')
        check(sum(i.file_size for i in src.infolist()) < LIMIT, '包体超过静态发布上限')
        files = {name: src.read(name) for name in names}
    check(all(files.values()) and regular(path) == before, '包内文件为空或发生变化')
    entry(files)
    return files


def atomic(path, data, work, mode=0o600):
    check(path.resolve() == path, f'拒绝链接 {path}')
    if os.path.lexists(path):
        regular(path)
    with tempfile.NamedTemporaryFile(dir=work, delete=False) as tmp:
        tmp.write(data)
        os.fchmod(tmp.fileno(), mode)
    os.replace(tmp.name, path)


def publish(dist, files, work):
    # 不替换挂载点、不删现有哈希资源。先到位依赖，后发布入口。
    sequence = sorted(files, key=lambda n: {BRIDGE: 1, TWIN: 2, INDEX: 3}.get(n, 0))
    for name in sequence:
        path = dist / name
        check(allowed(name) and path.resolve() == path, f'拒绝写入 {name}')
        path.parent.mkdir(exist_ok=True, mode=0o755)
        gz = dist / (name + '.gz')
        if os.path.lexists(path):
            regular(path)
        if os.path.lexists(gz):
            regular(gz)
    for name in sequence:
        path, data = dist / name, files[name]
        gz = dist / (name + '.gz')
        if path.exists() and path.read_bytes() == data:
            if gz.exists() and gzip.decompress(gz.read_bytes()) != data:
                atomic(gz, gzip.compress(data, compresslevel=6, mtime=0), work, 0o644)
            continue
        if gz.exists() or (len(data) >= 4096 and path.suffix in {'.css', '.js', '.json', '.html'}):
            atomic(gz, gzip.compress(data, compresslevel=6, mtime=0), work, 0o644)
        atomic(path, data, work, 0o644)


def docker(*args):
    return subprocess.check_output(['sudo', '-n', 'docker', *args], timeout=20, text=True).strip()


def container_ready_row(row):
    """Accept running containers without HEALTHCHECK, require healthy when present."""
    parts = row.split()
    return len(parts) >= 2 and parts[1] == 'running' and (len(parts) < 3 or parts[2] == 'healthy')


def state(dist):
    fmt = '{{.Id}} {{.State.Status}} {{with index .State "Health"}}{{.Status}}{{end}}'
    rows = docker('inspect', '--format', fmt, 'energy-static', 'energy-gateway', 'energy-server').splitlines()
    # Nginx 容器历史上没有 HEALTHCHECK，只有 energy-server 带 healthy 状态。
    # 所有容器必须 running，存在 healthcheck 时再要求 healthy，避免把正常的
    # energy-static / energy-gateway 误判为未就绪。
    check(len(rows) == 3 and all(container_ready_row(r) for r in rows), '容器未就绪')
    mounted = docker('inspect', '--format',
                     '{{range .Mounts}}{{if eq .Destination "/srv/ngx"}}{{.Source}}{{end}}{{end}}',
                     'energy-static')
    check(str(dist) == mounted and dist.resolve() == dist, 'energy-static 挂载不匹配')
    return rows


def fetch(url, compressed=False):
    # A failed attempt can emit a partial response before curl retries. Discard its
    # stdout: concatenating it with the next response causes a false digest mismatch.
    args = ['curl', '--noproxy', '*', '-fsS', '--connect-timeout', '8', '--max-time', '65']
    args.extend(['--compressed', '-H', 'Accept-Encoding: gzip'] if compressed else ['-H', 'Accept-Encoding: identity'])
    for attempt in range(3):
        try:
            return subprocess.check_output(args + [ORIGIN + url], timeout=70)
        except subprocess.CalledProcessError as error:
            if attempt == 2 or error.returncode not in (6, 7, 18, 22, 28, 52, 55, 56):
                raise
        except subprocess.TimeoutExpired:
            if attempt == 2:
                raise
        time.sleep(attempt + 1)


def verify(dist, files, identity):
    check(state(dist) == identity, '发布时容器已变化')
    health = json.loads(fetch('/api/noauth/energy/health'))
    check(health.get('status') == 'UP' and health.get('mqttReady') is True, '服务或 MQTT 未就绪')
    check(read_tree(dist, files, True) == files, '运行目录与包内容不一致')
    main = entry(files)
    for name in (INDEX, main, TWIN, BRIDGE):
        url = '/ngx/' + ('' if name == INDEX else name)
        check(digest(fetch(url)) == digest(files[name]), f'线上资源与发布包不符 {url}')
        if (dist / (name + '.gz')).exists():
            check(digest(fetch(url, True)) == digest(files[name]), f'线上压缩资源不符 {url}')
    print('入口、引擎、桥接、压缩资源及服务健康核对通过', main, file=sys.stderr, flush=True)


def plan(folder, live):
    seen, kept, candidates = {live}, [], []
    for file in sorted(folder.glob('*.zip'), reverse=True):
        match = HISTORY.fullmatch(file.name)
        check(match, '存在归属不明的历史包')
        sha = match.group(2)
        unpack(file, sha)
        if sha not in seen and len(kept) < 2:
            seen.add(sha)
            kept.append(file)
        else:
            candidates.append((file, regular(file)))
    return kept, candidates if len(kept) == 2 else []


def rotate(folder, active):
    kept, candidates = plan(folder, active)
    print('运行版', active, '可回滚包', [p.name for p in kept], file=sys.stderr)
    if candidates:
        ids = docker('ps', '-aq').split()
        check(ids, '无法排除容器引用')
        sources = docker('inspect', '--format', '{{range .Mounts}}{{println .Source}}{{end}}', *ids)
        mounts = {Path(src).resolve() for src in sources.splitlines() if src}
        for file, identity in candidates:
            check(not mounts.intersection([file, *file.parents]), '历史包仍有容器挂载')
            result = subprocess.run(['sudo', '-n', 'fuser', str(file)], capture_output=True, timeout=15)
            check(result.returncode == 1 and not result.stdout and not result.stderr, '无法排除历史包占用')
            check(regular(file) == identity, '历史包已变化')
        for file, identity in candidates:
            check(regular(file) == identity, '历史包已变化')
            file.unlink()
    print('清理', len(candidates), '个受管静态包，释放', sum(s[2] for _, s in candidates), '字节', file=sys.stderr)


def previous_files(dist, folder):
    record = folder / 'active.json'
    if not record.exists():
        return read_tree(dist, names_in(dist), True)
    regular(record)
    saved = json.loads(record.read_bytes())
    files = read_tree(dist, saved['files'], True)
    check(saved['files'] == {name: digest(data) for name, data in files.items()}, '运行版与验收记录不符')
    return files


def activate(dist, folder, work, before, after, containers, commands):
    previous = work / 'previous.zip'
    old_sha = archive(previous, before)
    new_sha = archive(work / 'next.zip', after)
    pending = folder / 'pending'
    if before != after:
        existing = list(folder.glob(f'*-{old_sha}.zip'))
        check(len(existing) <= 1, '历史包存在重复记录')
        backup = folder / f'{time.time_ns()}-{old_sha}.zip'
        if existing:
            check(HISTORY.fullmatch(existing[0].name), '历史包名称异常')
            unpack(existing[0], old_sha)
            existing[0].rename(backup)
        else:
            previous.rename(backup)
        check(unpack(backup, old_sha) == before, '旧版恢复包校验失败')
        print('已保护静态运行版', backup, file=sys.stderr, flush=True)
    verify(dist, before, containers)
    atomic(pending, (old_sha + '\n' + new_sha).encode(), work)
    try:
        publish(dist, after, work)
        verify(dist, after, containers)
        print('ACTIVE', flush=True)
        check(commands.readline() == b'VERIFY\n', '未通过页面验收')
        verify(dist, after, containers)
    except BaseException:
        print('验收中断，正在恢复受保护版本', old_sha, file=sys.stderr, flush=True)
        publish(dist, before, work)
        verify(dist, before, containers)
        pending.unlink()
        print('已恢复旧版，未清理历史包', file=sys.stderr)
        raise
    atomic(folder / 'active.json', json.dumps({
        'sha': new_sha, 'files': {name: digest(data) for name, data in after.items()}
    }, sort_keys=True).encode(), work)
    pending.unlink()
    rotate(folder, new_sha)
    verify(dist, after, containers)


@contextmanager
def stable_backend(root):
    # 与主门户共用同一把文件锁，不在前端验收中途切换 Java 容器。
    lock = root / '.energy-server-release.lock'
    identity = regular(lock)
    with os.fdopen(os.open(lock, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_SH | fcntl.LOCK_NB)
        check(regular(lock) == identity and os.fstat(handle.fileno()).st_ino == identity[1], '后端锁已变化')
        check(not os.path.lexists(root / '.pending-release'), '主门户还在验收')
        yield


def confirm_restored(dist, folder, sha, old, containers):
    # 仅允许重试同一个包。旧文件、压缩副本、已验收记录和可解压的回滚包需完全一致。
    pending = folder / 'pending'
    stamp = regular(pending)
    record = folder / 'active.json'
    accepted = regular(record)
    previous = json.loads(record.read_bytes())['sha']
    check(SHA.fullmatch(previous) and previous != sha and
          pending.read_bytes() == (previous + '\n' + sha).encode(), '上次发布与本次重试不匹配')
    packages = list(folder.glob(f'*-{previous}.zip'))
    check(len(packages) == 1 and HISTORY.fullmatch(packages[0].name), '缺少唯一的旧版恢复包')
    backup = regular(packages[0])
    check(unpack(packages[0], previous) == old == previous_files(dist, folder), '旧版未完整恢复')
    verify(dist, old, containers)
    check(state(dist) == containers and regular(record) == accepted and regular(pending) == stamp
          and regular(packages[0]) == backup and previous_files(dist, folder) == old, '恢复核验期间版本变化')
    pending.unlink()
    print('旧版恢复已核验，全部历史包保留', previous, file=sys.stderr, flush=True)


def serve(sha):
    dist = ROOT / 'dist'
    folder = ROOT / '.ngx-releases'
    check(ROOT.resolve() == ROOT and folder.resolve() == folder and SHA.fullmatch(sha), '发布路径或 SHA 异常')
    folder.mkdir(mode=0o700, exist_ok=True)
    lock = folder / 'release.lock'
    with stable_backend(Path('/opt/energy-app')), os.fdopen(
            os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600), 'w') as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        check(folder.stat().st_dev == dist.stat().st_dev, '跨设备无法原子切换')
        check(shutil.disk_usage(folder).free > 2 * LIMIT, '空间不足')
        containers = state(dist)
        old = previous_files(dist, folder)
        if os.path.lexists(folder / 'pending'):
            confirm_restored(dist, folder, sha, old, containers)
        else:
            verify(dist, old, containers)
        with tempfile.TemporaryDirectory(prefix='release-', dir=folder) as temp:
            work = Path(temp)
            print('READY', work.name, flush=True)
            check(sys.stdin.buffer.readline() == b'ACTIVATE\n', '上传中断，未切换')
            files = unpack(work / 'upload.zip', sha)
            activate(dist, folder, work, old, files, containers, sys.stdin.buffer)


def client(apply):
    root = Path(__file__).resolve().parents[1] / 'apps/web'
    dist = root / 'dist'
    files = read_tree(dist, names_in(dist))
    host = (root / 'src/features/scene-runtime/Original3dVisualHost.tsx').read_text()
    rev = re.search(r'const\s+engineRev\s*=\s*"([^"]+)"', host)[1]
    check(('twin-api-bridge-v3.js?_v=' + rev).encode() in files[TWIN], '请按铁律重新构建并核对引擎版本')
    for name in (TWIN, BRIDGE):
        expected = (root / 'public' / name).read_bytes()
        actual = files[name]
        if name == TWIN and actual != expected:
            # COS 加速构建会把 twin 页面内的桥接脚本改写为绝对地址。
            # 先还原成源码里的相对引用再比较，仍然保持引擎正文逐字一致。
            actual = re.sub(
                rb'<script>window\.__NGX_ASSET_BASE=.*?</script>\s*'
                rb'<script crossorigin="anonymous" src="https?://[^"/]+(?:/[^"/]*)*/ngx/twin-api-bridge-v3\.js\?_v=([^" ]+)"></script>',
                rb'<script src="./twin-api-bridge-v3.js?_v=\1"></script>',
                actual,
                count=1,
            )
        check(actual == expected, '构建未包含最新引擎')
    with tempfile.TemporaryDirectory(prefix='ngx-bundle-') as temp:
        package = Path(temp).resolve() / 'upload.zip'
        sha = archive(package, files)
        print('静态包', entry(files), rev, len(files), '个文件，上传包 SHA-256', sha, flush=True)
        if not apply:
            print('仅检查本地，不连接生产服务器')
            return
        check(sys.stdin.isatty(), '请通过终端执行，页面验收后需要输入 VERIFY')
        opts = ['-i', os.getenv('GUARD_SSH_KEY') or str(Path.home() / '.ssh/guard-ops'),
                '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
                '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=15', '-o', 'IPQoS=none']
        code = Path(__file__).read_bytes()
        command = f"python3 -u -c 'import sys; exec(sys.stdin.buffer.read({len(code)}))' serve {sha}"
        with subprocess.Popen(['ssh', *opts, HOST, command], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
            proc.stdin.write(code)
            proc.stdin.flush()
            response = proc.stdout.readline().decode().strip()
            m = re.fullmatch(r'READY (release-[a-z0-9_]+)', response)
            check(m, '未成功获取发布锁或验收旧版')
            destination = f'{HOST}:{ROOT}/.ngx-releases/{m[1]}/upload.zip'
            for attempt in range(3):
                try:
                    subprocess.run(['scp', *opts, str(package), destination], check=True, timeout=180)
                    break
                except subprocess.CalledProcessError:
                    if attempt == 2:
                        raise
                    time.sleep(2)
            proc.stdin.write(b'ACTIVATE\n')
            proc.stdin.flush()
            check(proc.stdout.readline() == b'ACTIVE\n', '静态包未通过启动验证')
            answer = input('请完成 ego lite 页面及权限验收，合格后输入 VERIFY，其他输入回滚到旧版并保留历史包\n')
            proc.stdin.write(b'VERIFY\n' if answer == 'VERIFY' else b'ROLLBACK\n')
            proc.stdin.flush()
            check(proc.wait() == 0, '静态发布未完成，请检查验收信息及回滚包')


if __name__ == '__main__':
    if sys.argv[1] == 'serve':
        try:
            serve(sys.argv[2])
        finally:
            subprocess.run(['df', '-h', str(ROOT)], stdout=sys.stderr)
    elif sys.argv[1] in ('check', 'apply'):
        client(sys.argv[1] == 'apply')
    else:
        raise SystemExit('请使用 node scripts/deploy-ngx.mjs --apply')
