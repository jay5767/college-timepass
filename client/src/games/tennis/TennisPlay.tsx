import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

interface TennisView {
  t: number;
  mode: "bot" | "human";
  selfRole: 1 | 2;
  matchState: "SERVE" | "PLAY" | "POINT_PAUSE" | "PAUSED" | "MATCH_OVER";
  serving: 1 | 2;
  paused: boolean;
  ball: { x: number; y: number; z: number };
  players: [
    { x: number; aimX: number; aimZ: number; swing: boolean },
    { x: number; aimX: number; aimZ: number; swing: boolean },
  ];
  score: {
    points: { 1: number; 2: number };
    games: { 1: number; 2: number };
  };
  lastEvent: { kind: string; player: number; at: number } | null;
  winnerRole: 1 | 2 | null;
  config: {
    SINGLES_WIDTH: number;
    COURT_LENGTH: number;
    HALF_LENGTH: number;
    HALF_WIDTH: number;
    P1_Z: number;
    P2_Z: number;
    NET_CENTER_HEIGHT: number;
    NET_POST_HEIGHT: number;
    PLAYER_SPEED: number;
  };
}

const POINT_LABELS = ["0", "15", "30", "40", "AD"];
function formatPoints(p1: number, p2: number): [string, string] {
  if (p1 >= 3 && p2 >= 3) {
    if (p1 === p2) return ["40", "40"];
    return p1 > p2 ? ["AD", "40"] : ["40", "AD"];
  }
  return [POINT_LABELS[p1] ?? "0", POINT_LABELS[p2] ?? "0"];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

export function TennisPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const view = room.gameView as TennisView | null;

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const hiddenCamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pauseDiagRef = useRef<HTMLCanvasElement | null>(null);
  const camStatusSpanRef = useRef<HTMLSpanElement | null>(null);
  const centroidSpanRef = useRef<HTMLSpanElement | null>(null);

  const [keyboardOnly, setKeyboardOnly] = useState(false);
  const [shotType, setShotType] = useState<"flat" | "topspin">("flat");
  const [trackMode, setTrackMode] = useState<"hand" | "blue" | "custom">("hand");
  const [camStatus, setCamStatus] = useState("INITIALIZING");
  const [collapsed, setCollapsed] = useState(false);
  const [showMask, setShowMask] = useState(false);
  const [showSliders, setShowSliders] = useState(false);
  const [hsv, setHsv] = useState({ hMin: 200, hMax: 300, sMin: 0.39, vMin: 0.24, vMax: 0.78 });
  const [serveHintVisible, setServeHintVisible] = useState(true);

  const stateRef = useRef({
    view: null as TennisView | null,
    snapshots: [] as TennisView[],
    localX: 0,
    aimX: 0,
    aimZ: -8,
    keys: new Set<string>(),
    lastInputSentAt: 0,
    lastInputSig: "",
    localSwingUntil: 0,
    oppSwingUntil: 0,
    trailPoints: new Float32Array(15 * 3),
    tracker: {
      active: false,
      mode: "hand" as "hand" | "blue" | "custom",
      showMask: false,
      collapsed: false,
      hMin: 200,
      hMax: 300,
      sMin: 0.39,
      sMax: 1.0,
      vMin: 0.24,
      vMax: 0.78,
      currentX: 0,
      targetX: 0,
      lastSeenAt: 0,
      lastProcessAt: 0,
      bbox: null as { x: number; y: number; w: number; h: number } | null,
    },
  });

  stateRef.current.view = view;
  stateRef.current.tracker.mode = trackMode;
  stateRef.current.tracker.showMask = showMask;
  stateRef.current.tracker.collapsed = collapsed;
  stateRef.current.tracker.hMin = hsv.hMin;
  stateRef.current.tracker.hMax = hsv.hMax;
  stateRef.current.tracker.sMin = hsv.sMin;
  stateRef.current.tracker.vMin = hsv.vMin;
  stateRef.current.tracker.vMax = hsv.vMax;

  useEffect(() => {
    if (!view) return;
    stateRef.current.snapshots.push(view);
    if (stateRef.current.snapshots.length > 10) stateRef.current.snapshots.shift();
    if (view.lastEvent && ["point", "game", "fault"].includes(view.lastEvent.kind)) {
      setServeHintVisible(false);
    }
  }, [view]);

  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const lastPinchAtRef = useRef<number>(0);

  // Camera + MediaPipe HandLandmarker startup
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    const tr = stateRef.current.tracker;
    if (keyboardOnly || !navigator.mediaDevices?.getUserMedia) {
      tr.active = false;
      setCamStatus(keyboardOnly ? "KEYBOARD ONLY" : "Camera unavailable, using keyboard");
      return;
    }

    setCamStatus("LOADING HAND AI...");
    Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } }),
      FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm"
      )
        .then((vision) =>
          HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
              delegate: "GPU",
            },
            runningMode: "VIDEO",
            numHands: 1,
          })
        )
        .catch(() => null),
    ])
      .then(([s, landmarker]) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          landmarker?.close();
          return;
        }
        stream = s;
        handLandmarkerRef.current = landmarker;
        const vid = hiddenVideoRef.current;
        if (vid) {
          vid.srcObject = s;
          void vid.play();
          tr.active = true;
          setCamStatus(landmarker ? "HAND AI READY" : "HSV TRACKING");
        }
      })
      .catch(() => {
        tr.active = false;
        setCamStatus("Camera unavailable, using keyboard");
      });

    return () => {
      cancelled = true;
      tr.active = false;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      handLandmarkerRef.current?.close();
      handLandmarkerRef.current = null;
    };
  }, [keyboardOnly]);

  // Three.js scene & render/tracking loop
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;

    const cfg = view?.config ?? {
      SINGLES_WIDTH: 10.97,
      COURT_LENGTH: 23.77,
      HALF_LENGTH: 11.885,
      HALF_WIDTH: 5.485,
      P1_Z: 11.885,
      P2_Z: -11.885,
      NET_CENTER_HEIGHT: 0.914,
      NET_POST_HEIGHT: 1.07,
      PLAYER_SPEED: 4,
    };

    const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x14181f);

    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 3.5, 14);
    camera.lookAt(0, 0.5, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(6, 14, 8);
    scene.add(dirLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshLambertMaterial({ color: 0x2a2f38 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const court = new THREE.Mesh(
      new THREE.PlaneGeometry(cfg.SINGLES_WIDTH, cfg.COURT_LENGTH),
      new THREE.MeshLambertMaterial({ color: 0x2277c2 })
    );
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.005;
    court.receiveShadow = true;
    scene.add(court);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const addLine = (w: number, l: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, l), lineMat);
      m.position.set(x, 0.01, z);
      scene.add(m);
    };
    addLine(0.06, cfg.COURT_LENGTH, -cfg.HALF_WIDTH, 0);
    addLine(0.06, cfg.COURT_LENGTH, cfg.HALF_WIDTH, 0);
    addLine(cfg.SINGLES_WIDTH, 0.06, 0, cfg.HALF_LENGTH);
    addLine(cfg.SINGLES_WIDTH, 0.06, 0, -cfg.HALF_LENGTH);
    addLine(cfg.SINGLES_WIDTH, 0.05, 0, 6.4);
    addLine(cfg.SINGLES_WIDTH, 0.05, 0, -6.4);
    addLine(0.05, 12.8, 0, 0);

    const netMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.SINGLES_WIDTH + 1.2, cfg.NET_CENTER_HEIGHT, 0.05),
      new THREE.MeshLambertMaterial({ color: 0x374151, transparent: true, opacity: 0.88 })
    );
    netMesh.position.set(0, cfg.NET_CENTER_HEIGHT / 2, 0);
    scene.add(netMesh);

    const netBand = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.SINGLES_WIDTH + 1.2, 0.07, 0.07),
      lineMat
    );
    netBand.position.set(0, cfg.NET_CENTER_HEIGHT, 0);
    scene.add(netBand);

    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, cfg.NET_POST_HEIGHT, 12);
    const postMat = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx * (cfg.HALF_WIDTH + 0.9), cfg.NET_POST_HEIGHT / 2, 0);
      scene.add(post);
    }

    const createPlayerMesh = (shirtColor: number, pantsColor: number) => {
      const root = new THREE.Group();
      const torsoMat = new THREE.MeshLambertMaterial({ color: shirtColor });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 12), torsoMat);
      torso.position.y = 1.05;
      torso.castShadow = true;
      root.add(torso);

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 14, 14),
        new THREE.MeshLambertMaterial({ color: 0xf1c27d })
      );
      head.position.y = 1.62;
      head.castShadow = true;
      root.add(head);

      const legGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.68, 10);
      const legMat = new THREE.MeshLambertMaterial({ color: pantsColor });
      for (const lx of [-0.11, 0.11]) {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(lx, 0.34, 0);
        root.add(leg);
      }

      const armGroup = new THREE.Group();
      armGroup.position.set(0.3, 1.3, 0);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.55, 10), torsoMat);
      arm.position.y = -0.22;
      armGroup.add(arm);
      const racket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.03, 14),
        new THREE.MeshLambertMaterial({ color: 0x111827 })
      );
      racket.rotation.x = Math.PI / 2;
      racket.position.set(0, -0.58, -0.15);
      armGroup.add(racket);
      root.add(armGroup);

      scene.add(root);
      return { root, armGroup, torsoMat };
    };

    const localAvatar = createPlayerMesh(0xf8fafc, 0x64748b);
    const oppAvatar = createPlayerMesh(0x10b981, 0x334155);
    localAvatar.root.position.set(0, 0, cfg.P1_Z);
    oppAvatar.root.position.set(0, 0, cfg.P2_Z);

    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshLambertMaterial({ color: 0xccff00 })
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.015;
    scene.add(ballShadow);

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(stateRef.current.trailPoints, 3));
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.65 })
    );
    scene.add(trailLine);

    const aimMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    aimMarker.rotation.x = -Math.PI / 2;
    aimMarker.position.set(0, 0.02, -8);
    scene.add(aimMarker);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const courtPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const planeHit = new THREE.Vector3();

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    const onPointerDown = (e: PointerEvent) => {
      const v = stateRef.current.view;
      if (!v || v.paused) return;
      pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(courtPlane, planeHit)) {
        const sign = v.selfRole === 2 ? -1 : 1;
        const wx = planeHit.x * sign;
        const wz = planeHit.z * sign;
        if ((v.selfRole === 1 && wz < -0.5) || (v.selfRole === 2 && wz > 0.5)) {
          stateRef.current.aimX = Math.max(-cfg.HALF_WIDTH, Math.min(cfg.HALF_WIDTH, wx));
          stateRef.current.aimZ =
            v.selfRole === 1
              ? Math.max(-cfg.HALF_LENGTH, Math.min(-0.5, wz))
              : Math.min(cfg.HALF_LENGTH, Math.max(0.5, wz));
        }
      }
      stateRef.current.localSwingUntil = performance.now() + 250;
      void sendAction("hit");
    };

    const onKeyDown = (e: KeyboardEvent) => {
      stateRef.current.keys.add(e.code);
      const v = stateRef.current.view;
      if (!v) return;
      if (e.code === "Escape") {
        void sendAction(v.paused ? "resume" : "pause");
      } else if ((e.code === "Space" || e.code === "Enter") && !v.paused) {
        e.preventDefault();
        stateRef.current.localSwingUntil = performance.now() + 250;
        void sendAction("hit");
      } else if (e.code === "KeyQ") {
        setShotType((prev) => {
          const next = prev === "flat" ? "topspin" : "flat";
          void sendAction("shotType", { value: next });
          return next;
        });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => stateRef.current.keys.delete(e.code);

    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    glCanvas.addEventListener("pointerdown", onPointerDown);

    // Pre-allocated 160x120 tracking buffers (zero per-frame GC)
    const TW = 160;
    const TH = 120;
    const mask = new Uint8Array(TW * TH);
    const visited = new Uint8Array(TW * TH);
    const queue = new Int32Array(TW * TH);

    let prevPalmX = 0.5;
    let prevPalmY = 0.5;
    let prevPalmAt = 0;

    const processCamera = (dt: number) => {
      const tr = stateRef.current.tracker;
      const vid = hiddenVideoRef.current;
      const hidCanvas = hiddenCamCanvasRef.current;
      const camCanvas = camCanvasRef.current;
      if (!tr.active || !vid || vid.readyState < 2) return;
      const now = performance.now();
      if (now - tr.lastProcessAt < 38) return; // ~26 Hz tracking keeps 60fps silky smooth
      tr.lastProcessAt = now;

      // 1. MediaPipe HandLandmarker Pipeline (glitch-free 21-point skeleton)
      const landmarker = handLandmarkerRef.current;
      if (tr.mode === "hand" && landmarker) {
        const res = landmarker.detectForVideo(vid, now);
        const hand = res.landmarks?.[0];
        if (hand && hand.length >= 21) {
          const palmX = (hand[0]!.x + hand[9]!.x) * 0.5;
          const palmY = (hand[0]!.y + hand[9]!.y) * 0.5;
          const handDt = Math.max(0.016, (now - prevPalmAt) / 1000);
          const handSpeed = prevPalmAt > 0 ? Math.hypot(palmX - prevPalmX, palmY - prevPalmY) / handDt : 0;
          prevPalmX = palmX;
          prevPalmY = palmY;
          prevPalmAt = now;
          tr.lastSeenAt = now;

          const n = 1 - palmX;
          const maxX = cfg.HALF_WIDTH - 1;
          const rawTarget = -maxX + 2 * maxX * n;
          if (Math.abs(rawTarget - tr.targetX) > cfg.HALF_WIDTH * 0.015) tr.targetX = rawTarget;
          tr.currentX += (tr.targetX - tr.currentX) * (1 - Math.exp(-16 * dt));
          stateRef.current.localX = tr.currentX;

          // Hand Y controls aim depth on far court
          const v = stateRef.current.view;
          if (v) {
            const sign = v.selfRole === 2 ? -1 : 1;
            const depth = 3 + (1 - Math.max(0.15, Math.min(0.85, palmY))) * (cfg.HALF_LENGTH - 4);
            stateRef.current.aimZ = -sign * depth;
          }

          // Shoot triggers: Pinch OR Closed Fist OR Quick Hand Wave OR Ball in Reach
          const pinchDist = Math.hypot(hand[4]!.x - hand[8]!.x, hand[4]!.y - hand[8]!.y);
          const isFist = hand[12]!.y > hand[10]!.y && hand[16]!.y > hand[14]!.y;
          const isWave = handSpeed > 0.85;
          let ballInReach = false;
          if (v && v.matchState === "PLAY") {
            const onSide = v.selfRole === 1 ? v.ball.z > 0 : v.ball.z < 0;
            const pZ = v.selfRole === 1 ? cfg.P1_Z : cfg.P2_Z;
            if (onSide && Math.hypot(v.ball.x - tr.currentX, v.ball.z - pZ) <= 2.2) {
              ballInReach = true;
            }
          }

          const shouldSwing = pinchDist < 0.068 || isFist || isWave || ballInReach;
          if (shouldSwing && now - lastPinchAtRef.current > 300) {
            lastPinchAtRef.current = now;
            stateRef.current.localSwingUntil = now + 250;
            void sendAction("hit");
            if (camStatusSpanRef.current) camStatusSpanRef.current.textContent = "SWING!";
          } else if (now - lastPinchAtRef.current > 250) {
            if (camStatusSpanRef.current) camStatusSpanRef.current.textContent = "HAND TRACKED";
          }

          if (centroidSpanRef.current) {
            centroidSpanRef.current.textContent = `${Math.round(palmX * 640)}, ${Math.round(palmY * 480)}`;
          }
        } else if (now - tr.lastSeenAt > 300) {
          if (camStatusSpanRef.current) camStatusSpanRef.current.textContent = "SHOW HAND";
        }

        if (!tr.collapsed && camCanvas) {
          const cctx = camCanvas.getContext("2d");
          if (cctx) {
            cctx.save();
            cctx.translate(186, 0);
            cctx.scale(-1, 1);
            cctx.drawImage(vid, 0, 0, 186, 140);
            if (hand && hand.length >= 21) {
              cctx.strokeStyle = "#22c55e";
              cctx.lineWidth = 2;
              for (const [a, b] of HAND_CONNECTIONS) {
                const pa = hand[a]!;
                const pb = hand[b]!;
                cctx.beginPath();
                cctx.moveTo(pa.x * 186, pa.y * 140);
                cctx.lineTo(pb.x * 186, pb.y * 140);
                cctx.stroke();
              }
              cctx.fillStyle = "#fde047";
              for (const pt of hand) {
                cctx.beginPath();
                cctx.arc(pt.x * 186, pt.y * 140, 2.5, 0, Math.PI * 2);
                cctx.fill();
              }
            }
            cctx.restore();
          }
        }
        return;
      }

      // 2. Fallback / Blue-Object HSV Tracker
      if (!hidCanvas) return;
      const hctx = hidCanvas.getContext("2d", { willReadFrequently: true });
      if (!hctx) return;

      hctx.drawImage(vid, 0, 0, TW, TH);
      const data = hctx.getImageData(0, 0, TW, TH).data;
      mask.fill(0);
      visited.fill(0);

      for (let i = 0; i < TW * TH; i++) {
        const idx = i * 4;
        const [h, s, v] = rgbToHsv(data[idx]!, data[idx + 1]!, data[idx + 2]!);
        if (tr.mode === "hand") {
          if ((h <= 50 || h >= 330) && s >= 0.14 && s <= 0.82 && v >= 0.22) mask[i] = 1;
        } else if (h >= tr.hMin && h <= tr.hMax && s >= tr.sMin && s <= tr.sMax && v >= tr.vMin && v <= tr.vMax) {
          mask[i] = 1;
        }
      }

      let bestCount = 0;
      let bestSumX = 0;
      let bestSumY = 0;
      let bestBox: { x: number; y: number; w: number; h: number } | null = null;
      for (let i = 0; i < TW * TH; i++) {
        if (!mask[i] || visited[i]) continue;
        let head = 0;
        let tail = 0;
        queue[tail++] = i;
        visited[i] = 1;
        let cnt = 0;
        let sx = 0;
        let sy = 0;
        let minX = TW;
        let maxX = 0;
        let minY = TH;
        let maxY = 0;
        while (head < tail) {
          const cur = queue[head++]!;
          const cx = cur % TW;
          const cy = (cur - cx) / TW;
          cnt++;
          sx += cx;
          sy += cy;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          if (cx > 0 && mask[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; queue[tail++] = cur - 1; }
          if (cx < TW - 1 && mask[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; queue[tail++] = cur + 1; }
          if (cy > 0 && mask[cur - TW] && !visited[cur - TW]) { visited[cur - TW] = 1; queue[tail++] = cur - TW; }
          if (cy < TH - 1 && mask[cur + TW] && !visited[cur + TW]) { visited[cur + TW] = 1; queue[tail++] = cur + TW; }
        }
        if (cnt > bestCount) {
          bestCount = cnt;
          bestSumX = sx;
          bestSumY = sy;
          bestBox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
        }
      }

      if (bestCount >= 22 && bestBox) {
        const cx = bestSumX / bestCount;
        const cy = bestSumY / bestCount;
        tr.bbox = bestBox;
        tr.lastSeenAt = now;
        const n = 1 - cx / TW;
        const maxX = cfg.HALF_WIDTH - 1;
        const rawTarget = -maxX + 2 * maxX * n;
        if (Math.abs(rawTarget - tr.targetX) > cfg.HALF_WIDTH * 0.02) tr.targetX = rawTarget;
        tr.currentX += (tr.targetX - tr.currentX) * (1 - Math.exp(-14 * dt));
        stateRef.current.localX = tr.currentX;
        if (camStatusSpanRef.current) camStatusSpanRef.current.textContent = "TRACKING";
        if (centroidSpanRef.current) centroidSpanRef.current.textContent = `${Math.round(cx * 4)}, ${Math.round(cy * 4)}`;
      } else if (now - tr.lastSeenAt > 300) {
        tr.bbox = null;
        if (camStatusSpanRef.current) camStatusSpanRef.current.textContent = "NO TRACKING";
      }

      if (!tr.collapsed && camCanvas) {
        const cctx = camCanvas.getContext("2d");
        if (cctx) {
          if (tr.showMask) {
            cctx.fillStyle = "#000";
            cctx.fillRect(0, 0, 186, 140);
            cctx.fillStyle = "#fff";
            const sx = 186 / TW;
            const sy = 140 / TH;
            for (let gy = 0; gy < TH; gy++) {
              for (let gx = 0; gx < TW; gx++) {
                if (mask[gy * TW + gx]) cctx.fillRect(186 - (gx + 1) * sx, gy * sy, sx + 0.5, sy + 0.5);
              }
            }
          } else {
            cctx.save();
            cctx.translate(186, 0);
            cctx.scale(-1, 1);
            cctx.drawImage(vid, 0, 0, 186, 140);
            if (tr.bbox) {
              cctx.strokeStyle = "#22c55e";
              cctx.lineWidth = 2;
              cctx.strokeRect((tr.bbox.x / TW) * 186, (tr.bbox.y / TH) * 140, (tr.bbox.w / TW) * 186, (tr.bbox.h / TH) * 140);
            }
            cctx.restore();
          }
        }
      }
    };

    let lastFrame = performance.now();
    let rafId = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;
      const st = stateRef.current;
      const v = st.view;

      if (v && !v.paused) {
        oppAvatar.torsoMat.color.setHex(v.mode === "bot" ? 0x10b981 : 0xdc2626);
        processCamera(dt);

        let move = 0;
        if (st.keys.has("KeyA") || st.keys.has("ArrowLeft")) move -= 1;
        if (st.keys.has("KeyD") || st.keys.has("ArrowRight")) move += 1;
        const maxX = cfg.HALF_WIDTH - 1;
        if (move !== 0) {
          st.localX = Math.max(-maxX, Math.min(maxX, st.localX + move * cfg.PLAYER_SPEED * dt));
        }

        let aimDz = 0;
        if (st.keys.has("KeyW") || st.keys.has("ArrowUp")) aimDz -= 1;
        if (st.keys.has("KeyS") || st.keys.has("ArrowDown")) aimDz += 1;
        if (aimDz !== 0) {
          const sign = v.selfRole === 2 ? -1 : 1;
          st.aimZ += aimDz * sign * 6 * dt;
          st.aimZ =
            v.selfRole === 1
              ? Math.max(-cfg.HALF_LENGTH, Math.min(-0.5, st.aimZ))
              : Math.min(cfg.HALF_LENGTH, Math.max(0.5, st.aimZ));
        }

        const sig = `${st.localX.toFixed(2)}:${st.aimX.toFixed(2)}:${st.aimZ.toFixed(2)}`;
        if ((sig !== st.lastInputSig && now - st.lastInputSentAt >= 33) || now - st.lastInputSentAt >= 500) {
          st.lastInputSig = sig;
          st.lastInputSentAt = now;
          void sendAction("input", { x: st.localX, aimX: st.aimX, aimZ: st.aimZ });
        }

        // Snapshot interpolation (~100ms behind)
        const snaps = st.snapshots;
        if (snaps.length > 0) {
          const renderT = Date.now() - 100;
          let a = snaps[0]!;
          let b = snaps[snaps.length - 1]!;
          for (let i = 0; i < snaps.length - 1; i++) {
            if (snaps[i]!.t <= renderT && snaps[i + 1]!.t >= renderT) {
              a = snaps[i]!;
              b = snaps[i + 1]!;
              break;
            }
          }
          const alpha = Math.max(0, Math.min(1, (renderT - a.t) / Math.max(1, b.t - a.t)));
          const lerp = (u: number, w: number) => u + (w - u) * alpha;
          const mirror = v.selfRole === 2 ? -1 : 1;

          ballMesh.position.set(lerp(a.ball.x, b.ball.x) * mirror, lerp(a.ball.y, b.ball.y), lerp(a.ball.z, b.ball.z) * mirror);
          ballShadow.position.set(ballMesh.position.x, 0.015, ballMesh.position.z);
          const shScale = Math.max(0.4, 1 - ballMesh.position.y * 0.15);
          ballShadow.scale.set(shScale, shScale, 1);

          for (let i = 14; i > 0; i--) {
            st.trailPoints[i * 3] = st.trailPoints[(i - 1) * 3]!;
            st.trailPoints[i * 3 + 1] = st.trailPoints[(i - 1) * 3 + 1]!;
            st.trailPoints[i * 3 + 2] = st.trailPoints[(i - 1) * 3 + 2]!;
          }
          st.trailPoints[0] = ballMesh.position.x;
          st.trailPoints[1] = ballMesh.position.y;
          st.trailPoints[2] = ballMesh.position.z;
          trailGeo.attributes.position!.needsUpdate = true;

          const oppIdx = v.selfRole === 1 ? 1 : 0;
          oppAvatar.root.position.set(lerp(a.players[oppIdx]!.x, b.players[oppIdx]!.x) * mirror, 0, cfg.P2_Z);
          if (b.players[oppIdx]!.swing) st.oppSwingUntil = now + 100;

          localAvatar.root.position.x = st.localX * mirror;
          localAvatar.root.position.z = cfg.P1_Z;
          aimMarker.position.set(st.aimX * mirror, 0.02, st.aimZ * mirror);
        }

        localAvatar.armGroup.rotation.x = now < st.localSwingUntil ? -1.1 : 0;
        oppAvatar.armGroup.rotation.x = now < st.oppSwingUntil ? 1.1 : 0;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      glCanvas.removeEventListener("pointerdown", onPointerDown);
      renderer.dispose();
    };
  }, [sendAction]);

  useEffect(() => {
    if (!view?.paused) return;
    const dc = pauseDiagRef.current;
    if (!dc) return;
    const dctx = dc.getContext("2d");
    if (!dctx) return;
    dctx.fillStyle = "#1f6fb8";
    dctx.fillRect(0, 0, 280, 140);
    dctx.strokeStyle = "#fff";
    dctx.lineWidth = 2;
    dctx.strokeRect(20, 12, 240, 116);
    dctx.beginPath();
    dctx.moveTo(20, 70);
    dctx.lineTo(260, 70);
    dctx.stroke();
    dctx.setLineDash([6, 4]);
    dctx.strokeStyle = "#fde047";
    dctx.lineWidth = 3;
    dctx.beginPath();
    dctx.moveTo(140, 116);
    dctx.lineTo(195, 32);
    dctx.stroke();
    dctx.setLineDash([]);
    dctx.fillStyle = "#fff";
    dctx.beginPath();
    dctx.arc(140, 116, 8, 0, Math.PI * 2);
    dctx.fill();
  }, [view?.paused]);

  const handleCalibrate = () => {
    const hid = hiddenCamCanvasRef.current;
    if (!stateRef.current.tracker.active || !hid) return;
    const ctx = hid.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const img = ctx.getImageData(60, 40, 40, 40).data;
    let sumH = 0;
    let cnt = 0;
    for (let i = 0; i < img.length; i += 4) {
      const [h, s] = rgbToHsv(img[i]!, img[i + 1]!, img[i + 2]!);
      if (s > 0.12) {
        sumH += h;
        cnt++;
      }
    }
    if (cnt > 0) {
      const avg = sumH / cnt;
      setTrackMode("custom");
      setHsv((prev) => ({
        ...prev,
        hMin: Math.max(0, Math.round(avg - 18)),
        hMax: Math.min(360, Math.round(avg + 18)),
      }));
    }
  };

  const myRole = view?.selfRole ?? 1;
  const oppRole: 1 | 2 = myRole === 1 ? 2 : 1;
  const [pMy, pOpp] = view
    ? formatPoints(view.score.points[myRole], view.score.points[oppRole])
    : ["0", "0"];

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#14181f] text-white select-none">
      <canvas ref={glCanvasRef} className="block h-full w-full touch-none" />
      <video ref={hiddenVideoRef} playsInline muted className="hidden" />
      <canvas ref={hiddenCamCanvasRef} width={160} height={120} className="hidden" />

      {/* Top-Left Scoreboard */}
      <div className="absolute top-3 left-3 z-10 min-w-[180px] rounded-xl border border-white/15 bg-[#0f141c]/80 px-3 py-2 text-xs">
        <div className="font-bold tracking-wider text-blue-300">BLUE BALL TENNIS</div>
        <div className="mt-1">YOU: {view?.score.games[myRole] ?? 0} games | {pMy}</div>
        <div>{view?.mode === "bot" ? "BOT" : "OPPONENT"}: {view?.score.games[oppRole] ?? 0} games | {pOpp}</div>
      </div>

      {/* Top-Center Pause */}
      <div className="absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-white/15 bg-[#0f141c]/80 px-3 py-1.5 text-xs">
        <button
          type="button"
          onClick={() => void sendAction(view?.paused ? "resume" : "pause")}
          className="rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 font-semibold"
        >
          Pause (Esc)
        </button>
        <button
          type="button"
          onClick={() => void leaveRoom()}
          className="rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 font-semibold"
        >
          Leave
        </button>
      </div>

      {/* Top-Right Camera Tracker Panel */}
      <div className="absolute top-3 right-3 z-10 w-[204px] rounded-xl border border-white/15 bg-[#0f141c]/85 p-2 text-xs">
        <div className="mb-1 flex items-center justify-between">
          <span ref={camStatusSpanRef} className="text-[11px] font-semibold text-blue-300">{camStatus}</span>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded border border-slate-600 px-1.5 py-0.5 text-[10px]"
          >
            {collapsed ? "+" : "-"}
          </button>
        </div>
        {!collapsed && (
          <div>
            <canvas ref={camCanvasRef} width={186} height={140} className="block h-[140px] w-[186px] rounded bg-black" />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-300">
              <span ref={centroidSpanRef}>0, 0</span>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keyboardOnly}
                  onChange={(e) => setKeyboardOnly(e.target.checked)}
                />
                KB Only
              </label>
            </div>
            <div className="mt-1 flex gap-1">
              <button
                type="button"
                onClick={() => setTrackMode("hand")}
                className={`flex-1 rounded border py-1 text-[11px] ${trackMode === "hand" ? "border-blue-400 bg-blue-600" : "border-slate-600 bg-slate-800"}`}
              >
                Hand
              </button>
              <button
                type="button"
                onClick={() => setTrackMode("blue")}
                className={`flex-1 rounded border py-1 text-[11px] ${trackMode === "blue" ? "border-blue-400 bg-blue-600" : "border-slate-600 bg-slate-800"}`}
              >
                Blue
              </button>
            </div>
            <div className="mt-1 flex gap-1">
              <button
                type="button"
                onClick={handleCalibrate}
                className="flex-1 rounded border border-slate-600 bg-slate-800 py-1 text-[11px]"
              >
                Calibrate
              </button>
              <button
                type="button"
                onClick={() => setShowMask((m) => !m)}
                className="flex-1 rounded border border-slate-600 bg-slate-800 py-1 text-[11px]"
              >
                {showMask ? "Video" : "Mask"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowSliders((s) => !s)}
              className="mt-1 w-full rounded border border-slate-600 bg-slate-800 py-0.5 text-[11px]"
            >
              HSV Sliders
            </button>
            {showSliders && (
              <div className="mt-1.5 grid gap-1 text-[10px]">
                <label>H Min {hsv.hMin}<input type="range" min={0} max={360} value={hsv.hMin} onChange={(e) => setHsv((p) => ({ ...p, hMin: Number(e.target.value) }))} className="w-full" /></label>
                <label>H Max {hsv.hMax}<input type="range" min={0} max={360} value={hsv.hMax} onChange={(e) => setHsv((p) => ({ ...p, hMax: Number(e.target.value) }))} className="w-full" /></label>
                <label>S Min {hsv.sMin}<input type="range" min={0} max={1} step={0.01} value={hsv.sMin} onChange={(e) => setHsv((p) => ({ ...p, sMin: Number(e.target.value) }))} className="w-full" /></label>
                <label>V Min {hsv.vMin}<input type="range" min={0} max={1} step={0.01} value={hsv.vMin} onChange={(e) => setHsv((p) => ({ ...p, vMin: Number(e.target.value) }))} className="w-full" /></label>
                <label>V Max {hsv.vMax}<input type="range" min={0} max={1} step={0.01} value={hsv.vMax} onChange={(e) => setHsv((p) => ({ ...p, vMax: Number(e.target.value) }))} className="w-full" /></label>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Controls */}
      <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1 rounded-xl border border-white/15 bg-[#0f141c]/80 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span>Shot:</span>
          <button
            type="button"
            onClick={() => {
              const next = shotType === "flat" ? "topspin" : "flat";
              setShotType(next);
              void sendAction("shotType", { value: next });
            }}
            className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 font-bold"
          >
            {shotType.toUpperCase()}
          </button>
          <span className="text-slate-400">(Q)</span>
        </div>
        <div>Input: {keyboardOnly || camStatus.includes("unavailable") ? "KEYBOARD" : "CAMERA + KB"}</div>
      </div>

      {/* Bottom-Center Serve Hint */}
      {serveHintVisible && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 rounded-xl border border-white/15 bg-[#0f141c]/85 px-4 py-2 text-xs font-semibold">
          Move with Blue Object or A/D, aim with W/S or Click, press Space to serve/hit
        </div>
      )}

      {/* Pause Overlay */}
      {view?.paused && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c1016]/85 p-5 backdrop-blur-sm">
          <div className="w-full max-w-[420px] rounded-2xl border border-slate-700 bg-[#1b222c] p-6 text-center shadow-2xl">
            <h2 className="mb-3 text-3xl font-bold">Game Controls</h2>
            <canvas ref={pauseDiagRef} width={280} height={140} className="mx-auto rounded-lg border border-slate-700" />
            <p className="my-3 text-xs text-slate-300">
              Move with Blue Object or A/D. Aim with W/S or Click. Hit with Space/Enter/Tap.
            </p>
            <button
              type="button"
              onClick={() => void sendAction("resume")}
              className="w-full rounded-xl border-2 border-[#4cd964] bg-gradient-to-r from-[#a3e635] via-[#facc15] to-[#fde047] py-3 text-lg font-bold text-slate-900"
            >
              RESUME GAME
            </button>
            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="mt-2 w-full rounded-xl border border-slate-600 bg-slate-800 py-2.5 text-sm font-semibold"
            >
              Leave Match
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
