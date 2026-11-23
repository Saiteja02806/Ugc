import { Composition, registerRoot } from "remotion";
import React from "react";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/900.css";

import {
  VidmakeLaunchPromo,
  VIDMAKE_LAUNCH_FRAMES,
} from "./VidmakeLaunchPromo";
import { VidmakeLaunchV21, VIDMAKE_V21_FRAMES } from "./VidmakeLaunchV21";
import { VidmakeLaunchV22, VIDMAKE_V22_FRAMES, VIDMAKE_V22_FPS } from "./VidmakeLaunchV22";

export const VidmakeLaunchRoot: React.FC = () => (
  <>
  <Composition
    id="VidmakeLaunchPromo"
    component={VidmakeLaunchPromo}
    durationInFrames={VIDMAKE_LAUNCH_FRAMES}
    fps={30}
    width={1920}
    height={1080}
  />
  <Composition
    id="VidmakeLaunchV21"
    component={VidmakeLaunchV21}
    durationInFrames={VIDMAKE_V21_FRAMES}
    fps={30}
    width={1920}
    height={1080}
  />
  <Composition
    id="VidmakeLaunchV22"
    component={VidmakeLaunchV22}
    durationInFrames={VIDMAKE_V22_FRAMES}
    fps={VIDMAKE_V22_FPS}
    width={1920}
    height={1080}
  />
  </>
);

registerRoot(VidmakeLaunchRoot);
