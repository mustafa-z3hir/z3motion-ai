import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Camera,
  Mic,
  ShieldAlert,
  Cpu,
  Music,
  Presentation,
  MousePointer2,
  Activity,
  Brain,
  Lock
} from "lucide-react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import "./App.css";

type Mode = "Presentation" | "Music" | "PC Control";
type Screen = "login" | "calibration" | "dashboard";

type Point = {
  x: number;
  y: number;
};

type Landmark = {
  x: number;
  y: number;
  z: number;
};

function App() {
  const [activeMode, setActiveMode] = useState<Mode>("Presentation");
  const [screen, setScreen] = useState<Screen>("login");

  const [cameraStatus, setCameraStatus] = useState("Starting camera...");
  const [detectedGesture, setDetectedGesture] = useState("No Hand");
  const [handPoints, setHandPoints] = useState<Point[]>([]);

  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [calibrationStep, setCalibrationStep] = useState("Avucunu kameraya göster");
  const [calibrationGestures, setCalibrationGestures] = useState<string[]>([]);

  const [slideNumber, setSlideNumber] = useState(1);
  const [lastAction, setLastAction] = useState("Waiting for gesture action...");
  const [pointerMode, setPointerMode] = useState("Off");

  const [demoSlideTitle, setDemoSlideTitle] = useState("Z3Motion AI Demo");
  const [demoSlideNote, setDemoSlideNote] = useState("El hareketi bekleniyor...");
  const [actionFlash, setActionFlash] = useState(false);
  const [voiceText, setVoiceText] = useState("Z3RA hazır.");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceCommandActive, setVoiceCommandActive] = useState(false);
  const [lastVoiceCommand, setLastVoiceCommand] = useState("Henüz sesli komut yok.");
  const recognitionRef = useRef<any>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const animationRef = useRef<number | null>(null);

  const smoothedPointsRef = useRef<Point[]>([]);
  const wristHistoryRef = useRef<{ x: number; y: number; time: number }[]>([]);
  const lastSwipeRef = useRef(0);

  const lastActionTimeRef = useRef(0);
  const lastGestureRef = useRef("No Hand");

  useEffect(() => {
    let stopped = false;

    async function init() {
      try {
        setCameraStatus("Loading AI model...");

        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );

        const handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1
        });

        handLandmarkerRef.current = handLandmarker;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: 640,
            height: 360,
            facingMode: "user"
          },
          audio: false
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        setCameraStatus("Camera Active");
        predictLoop();
      } catch (error) {
        console.error(error);
        setCameraStatus("Camera / AI Permission Required");
      }
    }

    function predictLoop() {
      if (stopped) return;

      const video = videoRef.current;
      const landmarker = handLandmarkerRef.current;

      if (video && landmarker && video.readyState >= 2) {
        const result = landmarker.detectForVideo(video, performance.now());

        if (result.landmarks && result.landmarks.length > 0) {
          const rawPoints = result.landmarks[0].map((point) => ({
            x: point.x * 100,
            y: point.y * 100
          }));

          const smoothedPoints = smoothPoints(rawPoints, smoothedPointsRef.current, 0.65);
          smoothedPointsRef.current = smoothedPoints;

          setHandPoints(smoothedPoints);

          const swipeGesture = detectSwipe(result.landmarks[0], wristHistoryRef, lastSwipeRef);

          if (swipeGesture) {
            setDetectedGesture(swipeGesture);
          } else {
            setDetectedGesture(classifyGesture(result.landmarks[0]));
          }
        } else {
          setHandPoints([]);
          smoothedPointsRef.current = [];
          wristHistoryRef.current = [];
          setDetectedGesture("No Hand");
        }
      }

      animationRef.current = requestAnimationFrame(predictLoop);
    }

    init();

    return () => {
      stopped = true;

      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!videoRef.current || !streamRef.current) return;

    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => { });
  }, [screen]);

  useEffect(() => {
    if (screen !== "calibration") return;

    const requiredGestures = ["Palm", "Fist", "Point", "Peace"];

    if (!requiredGestures.includes(detectedGesture)) return;

    setCalibrationGestures((prev) => {
      if (prev.includes(detectedGesture)) return prev;

      const next = [...prev, detectedGesture];
      const progress = Math.round((next.length / requiredGestures.length) * 100);

      setCalibrationProgress(progress);

      if (!next.includes("Palm")) {
        setCalibrationStep("Avucunu kameraya göster");
      } else if (!next.includes("Fist")) {
        setCalibrationStep("Yumruk hareketini yap");
      } else if (!next.includes("Point")) {
        setCalibrationStep("İşaret parmağınla göster");
      } else if (!next.includes("Peace")) {
        setCalibrationStep("Peace hareketini yap");
      } else {
        setCalibrationStep("Senkronizasyon tamamlandı");
      }

      return next;
    });
  }, [detectedGesture, screen]);

  useEffect(() => {
    const now = performance.now();

    if (screen !== "dashboard") return;
    if (detectedGesture === "No Hand") return;

    const isSwipe = detectedGesture === "Swipe Right" || detectedGesture === "Swipe Left";

    if (!isSwipe && detectedGesture === lastGestureRef.current) {
      return;
    }

    if (now - lastActionTimeRef.current < 700) {
      return;
    }

    lastGestureRef.current = detectedGesture;
    lastActionTimeRef.current = now;

    runGestureAction(detectedGesture);
  }, [detectedGesture, activeMode, screen]);

  function startDemoLogin() {
    setCalibrationProgress(0);
    setCalibrationGestures([]);
    setCalibrationStep("Avucunu kameraya göster");
    setScreen("calibration");
  }

  function triggerDemoAction(title: string, note: string, voice: string) {
    setDemoSlideTitle(title);
    setDemoSlideNote(note);
    setLastAction(note);
    setVoiceText(voice);

    setActionFlash(true);
    window.setTimeout(() => setActionFlash(false), 450);

    speakZ3RA(voice);
  }

  function speakZ3RA(text: string) {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const voices = window.speechSynthesis.getVoices();

    const preferredVoice =
      voices.find((voice) =>
        /seda|zira|female|woman|kadın|turkish|türkçe/i.test(voice.name)
      ) ||
      voices.find((voice) => voice.lang.toLowerCase().startsWith("tr")) ||
      voices[0];

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "tr-TR";
    utterance.rate = 1;
    utterance.pitch = 1.18;

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }

  function runGestureAction(gesture: string) {
    if (activeMode === "Presentation") {
      if (gesture === "Swipe Right") {
        setSlideNumber((prev) => {
          const next = Math.min(prev + 1, 20);
          triggerDemoAction(
            `Slide ${next}`,
            "Presentation: sonraki slayt tetiklendi",
            "Sonraki slayta geçildi."
          );
          return next;
        });
        return;
      }

      if (gesture === "Swipe Left") {
        setSlideNumber((prev) => {
          const next = Math.max(prev - 1, 1);
          triggerDemoAction(
            `Slide ${next}`,
            "Presentation: önceki slayt tetiklendi",
            "Önceki slayta dönüldü."
          );
          return next;
        });
        return;
      }

      if (gesture === "Point") {
        setPointerMode("Pointer Active");
        triggerDemoAction("Pointer Mode", "Presentation: pointer modu aktif", "Pointer modu aktif.");
        return;
      }

      if (gesture === "Peace") {
        setPointerMode("Laser Mode");
        triggerDemoAction("Laser Pointer", "Presentation: lazer pointer aktif", "Lazer pointer aktif.");
        return;
      }

      if (gesture === "Pinch") {
        triggerDemoAction("Select / Click", "Presentation: seçim tıklaması simüle edildi", "Seçim işlemi yapıldı.");
        return;
      }

      if (gesture === "Fist") {
        setPointerMode("Paused");
        triggerDemoAction("Gesture Paused", "Presentation: hareket kontrolü duraklatıldı", "Hareket kontrolü duraklatıldı.");
        return;
      }

      if (gesture === "Palm") {
        setPointerMode("Ready");
        triggerDemoAction("Ready", "Presentation: sistem hazır", "Sunum kontrolü hazır.");
        return;
      }
    }

    if (activeMode === "Music") {
      if (gesture === "Palm") {
        triggerDemoAction("Music Play / Pause", "Music: oynat duraklat simüle edildi", "Müzik oynat duraklat.");
        return;
      }

      if (gesture === "Swipe Right") {
        triggerDemoAction("Next Track", "Music: sonraki şarkı simüle edildi", "Sonraki şarkıya geçildi.");
        return;
      }

      if (gesture === "Swipe Left") {
        triggerDemoAction("Previous Track", "Music: önceki şarkı simüle edildi", "Önceki şarkıya dönüldü.");
        return;
      }

      if (gesture === "Pinch") {
        triggerDemoAction("Volume Control", "Music: ses kontrolü seçildi", "Ses kontrolü seçildi.");
        return;
      }

      if (gesture === "Peace") {
        triggerDemoAction("Mute Toggle", "Music: mute aç kapa simüle edildi", "Sessize alma değiştirildi.");
        return;
      }
    }

    if (activeMode === "PC Control") {
      if (gesture === "Point") {
        setPointerMode("Mouse Pointer");
        triggerDemoAction("Mouse Pointer", "PC Control: mouse pointer modu aktif", "Mouse kontrol modu aktif.");
        return;
      }

      if (gesture === "Pinch") {
        triggerDemoAction("Left Click", "PC Control: sol tık simüle edildi", "Sol tık yapıldı.");
        return;
      }

      if (gesture === "Swipe Right") {
        triggerDemoAction("Window Switch", "PC Control: Alt Tab simüle edildi", "Pencere geçişi yapıldı.");
        return;
      }

      if (gesture === "Fist") {
        triggerDemoAction("Control Locked", "PC Control: kontrol kilitlendi", "Kontrol kilitlendi.");
        return;
      }
    }
  }

  function startVoiceCommand() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      triggerDemoAction(
        "Voice Error",
        "Tarayıcı sesli komutu desteklemiyor",
        "Bu tarayıcı sesli komutu desteklemiyor."
      );
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = "tr-TR";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setVoiceCommandActive(true);
      setLastVoiceCommand("Z3RA dinliyor...");
      triggerDemoAction(
        "Voice Online",
        "Z3RA sesli komut dinleme moduna geçti",
        "Sesli komut modu aktif."
      );
    };

    recognition.onresult = (event: any) => {
      const result = event.results[event.results.length - 1];
      const transcript = String(result[0].transcript || "").trim();

      setLastVoiceCommand(transcript);

      const normalized = transcript.toLowerCase();

      if (normalized.includes("zera") || normalized.includes("z3ra")) {
        executeVoiceCommand(normalized);
      } else {
        setVoiceText("Komut için Zera diye seslen.");
      }
    };

    recognition.onerror = () => {
      setVoiceCommandActive(false);
      setLastVoiceCommand("Mikrofon hatası veya izin verilmedi.");
    };

    recognition.onend = () => {
      if (voiceCommandActive) {
        try {
          recognition.start();
        } catch {
          setVoiceCommandActive(false);
        }
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  function stopVoiceCommand() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }

    setVoiceCommandActive(false);
    triggerDemoAction(
      "Voice Offline",
      "Z3RA sesli komut dinlemeyi durdurdu",
      "Sesli komut kapatıldı."
    );
  }

  function executeVoiceCommand(command: string) {
    if (command.includes("sunum")) {
      setActiveMode("Presentation");
      triggerDemoAction(
        "Presentation Mode",
        "Sesli komut ile sunum modu açıldı",
        "Sunum modu açıldı."
      );
      return;
    }

    if (command.includes("müzik") || command.includes("music")) {
      setActiveMode("Music");
      triggerDemoAction(
        "Music Mode",
        "Sesli komut ile müzik modu açıldı",
        "Müzik modu açıldı."
      );
      return;
    }

    if (command.includes("pc") || command.includes("bilgisayar")) {
      setActiveMode("PC Control");
      triggerDemoAction(
        "PC Control Mode",
        "Sesli komut ile PC kontrol modu açıldı",
        "Bilgisayar kontrol modu açıldı."
      );
      return;
    }

    if (command.includes("sonraki") || command.includes("ileri")) {
      runGestureAction("Swipe Right");
      return;
    }

    if (command.includes("önceki") || command.includes("geri")) {
      runGestureAction("Swipe Left");
      return;
    }

    if (command.includes("pointer") || command.includes("işaret")) {
      runGestureAction("Point");
      return;
    }

    if (command.includes("lazer")) {
      runGestureAction("Peace");
      return;
    }

    if (command.includes("tıkla") || command.includes("seç")) {
      runGestureAction("Pinch");
      return;
    }

    if (command.includes("kalibrasyon")) {
      setCalibrationProgress(0);
      setCalibrationGestures([]);
      setCalibrationStep("Avucunu kameraya göster");
      setScreen("calibration");

      triggerDemoAction(
        "Calibration",
        "Sesli komut ile kalibrasyon ekranı açıldı",
        "Kalibrasyon ekranı açıldı."
      );
      return;
    }

    if (command.includes("güvenlik")) {
      triggerDemoAction(
        "Security Status",
        "Güvenlik durumu düşük risk olarak görüntülendi",
        "Güvenlik durumu düşük risk."
      );
      return;
    }

    triggerDemoAction(
      "Unknown Command",
      "Z3RA komutu anlayamadı",
      "Bu komutu anlayamadım."
    );
  }
  if (screen === "login") {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo">
            <div className="auth-core" />
            <h1>Z3Motion AI</h1>
            <p>Z3RA Assistant • Gesture & Voice Automation</p>
          </div>

          <div className="auth-form">
            <label>Email</label>
            <input defaultValue="demo@z3motion.ai" />

            <label>Password</label>
            <input type="password" defaultValue="demo1234" />

            <button onClick={startDemoLogin}>Sign In Demo</button>
          </div>

          <div className="auth-footer">
            <span>Trial Demo License</span>
            <span>Security Layer Active</span>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "calibration") {
    return (
      <div className="calibration-page">
        <div className="calibration-card">
          <div className="calibration-left">
            <h1>Z3RA Calibration</h1>
            <p>İlk kullanım için kamera ve el hareketi senkronizasyonu yapılıyor.</p>

            <div className="calibration-step">
              <span>Current Step</span>
              <strong>{calibrationStep}</strong>
            </div>

            <div className="progress-wrap">
              <div className="progress-bar" style={{ width: `${calibrationProgress}%` }} />
            </div>

            <p className="progress-text">{calibrationProgress}% completed</p>
            <p className="progress-text">
              Okunan hareketler:{" "}
              {calibrationGestures.length > 0 ? calibrationGestures.join(", ") : "Bekleniyor"}
            </p>

            <div className="calibration-actions">
              <button disabled={calibrationProgress < 100} onClick={() => setScreen("dashboard")}>
                Continue to Dashboard
              </button>

              <button className="ghost" onClick={() => setScreen("dashboard")}>
                Skip Demo Calibration
              </button>
            </div>
          </div>

          <div className="calibration-camera">
            <div className="camera-header">Camera Sync • {cameraStatus}</div>

            <div className="calibration-camera-box">
              <video ref={videoRef} autoPlay muted playsInline className="camera-video" />

              <div className="camera-scan-line" />

              {handPoints.map((point, index) => (
                <div
                  key={index}
                  className="hand-point real-point"
                  style={{
                    left: `${100 - point.x}%`,
                    top: `${point.y}%`
                  }}
                />
              ))}

              <div className="gesture-badge">Detected: {detectedGesture}</div>
            </div>

            <div className="calibration-stats">
              <div>
                <span>Gesture</span>
                <strong>{detectedGesture}</strong>
              </div>
              <div>
                <span>Camera</span>
                <strong>{cameraStatus}</strong>
              </div>
              <div>
                <span>Sync</span>
                <strong>{calibrationProgress}%</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Z3Motion AI</h1>
          <p>Z3RA Assistant • Gesture & Voice Automation</p>
        </div>

        <div className="status">
          <span className="online">● Camera Ready</span>
          <span className="online">● Mic Ready</span>
          <span className="risk">Risk: Low</span>
        </div>
      </header>

      <main className="layout">
        <aside className="panel left">
          <PanelTitle title="System" />

          <InfoCard icon={<Cpu />} label="CPU/RAM" value="Demo Mode" />
          <InfoCard icon={<Camera />} label="Camera" value={cameraStatus} />
          <InfoCard icon={<Mic />} label="Voice" value="Wake word: Zera" />
          <InfoCard icon={<ShieldAlert />} label="Security" value="No active alerts" />

          <div className="mini-section">
            <h3>Modes</h3>

            <ModeButton
              icon={<Presentation />}
              name="Presentation"
              active={activeMode === "Presentation"}
              onClick={() => setActiveMode("Presentation")}
            />

            <ModeButton
              icon={<Music />}
              name="Music"
              active={activeMode === "Music"}
              onClick={() => setActiveMode("Music")}
            />

            <ModeButton
              icon={<MousePointer2 />}
              name="PC Control"
              active={activeMode === "PC Control"}
              onClick={() => setActiveMode("PC Control")}
            />
          </div>

          <div className="mini-section">
            <h3>License</h3>
            <div className="license-card">
              <span>Trial Demo</span>
              <strong>14 Days</strong>
            </div>
          </div>
        </aside>

        <section className="center">
          <div className="core-card">
            <motion.div
              className="ai-core"
              animate={{ rotate: 360 }}
              transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
            >
              <div className="ring ring1" />
              <div className="ring ring2" />
              <div className="ring ring3" />
              <div className="core-dot" />
            </motion.div>

            <div className="core-text">
              <h2>Z3RA</h2>
              <p>AI Core Online</p>
              <span>Active Mode: {activeMode}</span>
              <span>Slide: {slideNumber} • {pointerMode}</span>
            </div>

            <div className={actionFlash ? "demo-action-card flash" : "demo-action-card"}>
              <span>LIVE ACTION</span>
              <strong>{demoSlideTitle}</strong>
              <p>{demoSlideNote}</p>
            </div>

            <div className="hud-footer">
              <HudItem icon={<Activity />} label="Engine" value="Online" />
              <HudItem icon={<Brain />} label="AI" value="Hand Tracking" />
              <HudItem icon={<Lock />} label="Safety" value="Low Risk" />
            </div>
          </div>

          <div className="camera-overlay">
            <div className="camera-header">Camera Overlay • {cameraStatus}</div>

            <div className="camera-box">
              <video ref={videoRef} autoPlay muted playsInline className="camera-video" />

              <div className="camera-scan-line" />

              {handPoints.map((point, index) => (
                <div
                  key={index}
                  className="hand-point real-point"
                  style={{
                    left: `${100 - point.x}%`,
                    top: `${point.y}%`
                  }}
                />
              ))}

              <div className="gesture-badge">Hand Tracking: {detectedGesture}</div>
            </div>
          </div>
        </section>

        <aside className="panel right">
          <PanelTitle title="Z3RA Chat" />

          <div className="voice-control-card">
            <div>
              <span>VOICE COMMAND</span>
              <strong>{voiceCommandActive ? "Z3RA Listening..." : "Z3RA Standby"}</strong>
              <p>{lastVoiceCommand}</p>
            </div>

            <button
              className={voiceCommandActive ? "voice-button active" : "voice-button"}
              onClick={voiceCommandActive ? stopVoiceCommand : startVoiceCommand}
            >
              {voiceCommandActive ? "Stop Listening" : "Start Listening"}
            </button>
          </div>

          <div className="chat">
            <Message who="user" text="Zera, sunum modunu aç." />
            <Message who="ai" text="Sunum modu açıldı. Kamera ve el algılama hazır." />
            <Message who="user" text="Zera, güvenlik durumunu göster." />
            <Message
              who="ai"
              text={`Gesture Engine aktif. Algılanan hareket: ${detectedGesture}. Son işlem: ${lastAction}`}
            />
          </div>

          <div className="action-preview">
            <h3>Action Preview</h3>
            <p>Active Mode: {activeMode}</p>
            <p>Current gesture: {detectedGesture}</p>
            <p>Last action: {lastAction}</p>
            <p>Slide: {slideNumber}</p>
            <p>Pointer: {pointerMode}</p>
            <p>Z3RA Voice: {isSpeaking ? "Speaking..." : voiceText}</p>
            <p>Last Voice Command: {lastVoiceCommand}</p>

            <button
              className={voiceCommandActive ? "voice-button active" : "voice-button"}
              onClick={voiceCommandActive ? stopVoiceCommand : startVoiceCommand}
            >
              {voiceCommandActive ? "Stop Z3RA Listening" : "Start Z3RA Listening"}
            </button>
          </div>

          <div className="security-box">
            <h3>Security Center</h3>
            <p className="low">Low risk • Demo clean</p>
            <button>Open Alerts</button>
          </div>
        </aside>
      </main>
    </div>
  );
}

function smoothPoints(current: Point[], previous: Point[], factor = 0.65) {
  if (!previous.length || previous.length !== current.length) {
    return current;
  }

  return current.map((point, index) => ({
    x: previous[index].x * factor + point.x * (1 - factor),
    y: previous[index].y * factor + point.y * (1 - factor)
  }));
}

function detectSwipe(
  landmarks: Landmark[],
  historyRef: MutableRefObject<{ x: number; y: number; time: number }[]>,
  lastSwipeRef: MutableRefObject<number>
) {
  const wrist = landmarks[0];
  const now = performance.now();

  historyRef.current.push({
    x: wrist.x,
    y: wrist.y,
    time: now
  });

  historyRef.current = historyRef.current.filter((item) => now - item.time < 450);

  if (historyRef.current.length < 2) {
    return null;
  }

  const first = historyRef.current[0];
  const last = historyRef.current[historyRef.current.length - 1];

  const dx = last.x - first.x;
  const dy = Math.abs(last.y - first.y);
  const cooldownPassed = now - lastSwipeRef.current > 900;

  if (!cooldownPassed) {
    return null;
  }

  if (Math.abs(dx) > 0.22 && dy < 0.16) {
    lastSwipeRef.current = now;
    historyRef.current = [];
    return dx > 0 ? "Swipe Right" : "Swipe Left";
  }

  return null;
}

function classifyGesture(landmarks: Landmark[]) {
  const indexTip = landmarks[8];
  const indexPip = landmarks[6];

  const middleTip = landmarks[12];
  const middlePip = landmarks[10];

  const ringTip = landmarks[16];
  const ringPip = landmarks[14];

  const pinkyTip = landmarks[20];
  const pinkyPip = landmarks[18];

  const thumbTip = landmarks[4];

  const indexUp = indexTip.y < indexPip.y;
  const middleUp = middleTip.y < middlePip.y;
  const ringUp = ringTip.y < ringPip.y;
  const pinkyUp = pinkyTip.y < pinkyPip.y;

  const fingersUp = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

  const pinchDistance = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);

  if (pinchDistance < 0.045) {
    return "Pinch";
  }

  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return "Point";
  }

  if (indexUp && middleUp && !ringUp && !pinkyUp) {
    return "Peace";
  }

  if (fingersUp >= 4) {
    return "Palm";
  }

  if (fingersUp === 0) {
    return "Fist";
  }

  return "Hand";
}

function PanelTitle({ title }: { title: string }) {
  return <h2 className="panel-title">{title}</h2>;
}

function InfoCard({
  icon,
  label,
  value
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="info-card">
      <div className="icon">{icon}</div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function ModeButton({
  icon,
  name,
  active,
  onClick
}: {
  icon: ReactNode;
  name: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button className={active ? "mode active" : "mode"} onClick={onClick}>
      {icon}
      {name}
    </button>
  );
}

function Message({ who, text }: { who: "user" | "ai"; text: string }) {
  return (
    <div className={`message ${who}`}>
      <span>{who === "user" ? "You" : "Z3RA"}</span>
      <p>{text}</p>
    </div>
  );
}

function HudItem({
  icon,
  label,
  value
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="hud-item">
      {icon}
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

export default App;