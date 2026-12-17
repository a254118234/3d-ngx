import type { SVGProps } from "react";
import {
  EgCentrifugalChiller,
  EgEnergyPlatform,
  EgFlowWaves,
  EgFolderOpen,
  EgLayers,
  EgLayoutGrid,
  EgPipeNetwork,
  EgSparkles,
} from "@/icons/energy-glyph";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

export function WavesHorizontalIcon({ size = 24, ...props }: IconProps) {
  return <EgFlowWaves size={size} {...props} />;
}

export function IconDeviceLib({ size = 20, ...props }: IconProps) {
  return <EgCentrifugalChiller size={size} {...props} />;
}

export function IconUiLib({ size = 20, ...props }: IconProps) {
  return <EgLayoutGrid size={size} {...props} />;
}

export function IconProcessLib({ size = 20, ...props }: IconProps) {
  return <EgPipeNetwork size={size} {...props} />;
}

export function IconLayerLib({ size = 20, ...props }: IconProps) {
  return <EgLayers size={size} {...props} />;
}

export function IconPlatformLib({ size = 20, ...props }: IconProps) {
  return <EgEnergyPlatform size={size} {...props} />;
}

export function IconProjectLib({ size = 20, ...props }: IconProps) {
  return <EgFolderOpen size={size} {...props} />;
}

export function IconAi({ size = 18, ...props }: IconProps) {
  return <EgSparkles size={size} {...props} />;
}
