import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuthStore } from "../../store/authStore";
import { sessionAPI, proctoringAPI } from "../../api/services";
import AudioMonitor from "../../services/AudioMonitor";
import {
  AlertTriangle,
  Camera,
  Shield,
  Eye,
  Monitor,
  Mic,
  MicOff,
  Volume2,
} from "lucide-react";
import { showToast } from "../../hooks/useToast";

// Load face-api dynamically
let faceapi;
const loadFaceApi = async () => {
  if (!faceapi) {
    faceapi = await import("face-api.js");
  }
  return faceapi;
};

export default function ExamRoom() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [session, setSession] = useState(null);
  const [exam, setExam] = useState(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeLeft, setTimeLeft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [audioLevel, setAudioLevel] = useState(-100);
  const [audioViolations, setAudioViolations] = useState([]);
  const [proctoringStatus, setProctoringStatus] = useState({
    faceDetected: false,
    faceVerified: false,
    faceConfidence: 0,
    faceCount: 0, // ✅ ADD: Track actual face count
    headStable: true,
    headYaw: 0,
    headPitch: 0,
    gazeX: 0,
    gazeY: 0,
    violations: 0,
    audioViolations: 0,
    hasFocus: true,
  });
  const [showAlert, setShowAlert] = useState(null);
  const [recentViolations, setRecentViolations] = useState([]);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const proctoringIntervalRef = useRef(null);
  const audioMonitorRef = useRef(null);

  // Tracking refs for violations
  const gazeOffScreenStartTime = useRef(null);
  const totalHeadMovement = useRef(0);
  const lastViolationTime = useRef(0);
  const lastGazeX = useRef(0);
  const lastGazeY = useRef(0);
  const eyeMovementCount = useRef(0);
  const focusLostCount = useRef(0);
  const multipleFacesDetected = useRef(false);

  // Capture current video frame as base64
  const captureFrameAsBase64 = () => {
    if (!videoRef.current || !videoRef.current.videoWidth) return null;

    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.5);
  };

  // ========== AUDIO MONITORING SETUP ==========
  const setupAudioMonitoring = async () => {
    if (!audioEnabled) return;

    try {
      audioMonitorRef.current = new AudioMonitor();
      const started = await audioMonitorRef.current.start();

      if (started) {
        console.log("✅ Audio monitoring active");

        audioMonitorRef.current.on("AudioLevel", (data) => {
          setAudioLevel(data.average);
        });

        audioMonitorRef.current.on("Violation", async (violation) => {
          console.log("🔊 Audio violation:", violation);

          setRecentViolations((prev) =>
            [
              {
                id: Date.now(),
                type: violation.type,
                severity: violation.severity,
                message: violation.message,
                timestamp: new Date().toLocaleTimeString(),
              },
              ...prev,
            ].slice(0, 10),
          );

          setProctoringStatus((prev) => ({
            ...prev,
            audioViolations: prev.audioViolations + 1,
            violations: prev.violations + 1,
          }));

          setAudioViolations((prev) => [...prev, violation]);

          try {
            await proctoringAPI.logAudioViolation(sessionId, violation);
          } catch (err) {
            console.error("Failed to log audio violation:", err);
          }

          const severityColors = {
            high: "bg-red-500",
            medium: "bg-yellow-500",
            low: "bg-blue-500",
          };
          setShowAlert({
            message: `🔊 ${violation.message}`,
            type: severityColors[violation.severity] || "bg-yellow-500",
            timestamp: Date.now(),
          });
          setTimeout(() => setShowAlert(null), 5000);
        });
      }
    } catch (err) {
      console.error("Failed to setup audio monitoring:", err);
      setAudioEnabled(false);
    }
  };

  const stopAudioMonitoring = () => {
    if (audioMonitorRef.current) {
      audioMonitorRef.current.stop();
      audioMonitorRef.current = null;
    }
  };
  // ========== END AUDIO MONITORING ==========

  // Load face-api models
  useEffect(() => {
    const initFaceApi = async () => {
      try {
        const faceapiModule = await loadFaceApi();
        const MODEL_URL =
          "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";

        await Promise.all([
          faceapiModule.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapiModule.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapiModule.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);

        console.log("✅ Face-api models loaded");
        setModelsLoaded(true);
        startCamera();
      } catch (err) {
        console.error("Failed to load face-api:", err);
      }
    };

    initFaceApi();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (timerRef.current) clearInterval(timerRef.current);
      if (proctoringIntervalRef.current)
        clearInterval(proctoringIntervalRef.current);
      stopAudioMonitoring();
    };
  }, []);

  // Start camera with audio permission
  const startCamera = async () => {
    try {
      console.log("📷 Starting camera with audio...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: true,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;

        await new Promise((resolve) => {
          videoRef.current.onloadedmetadata = () => resolve();
        });

        await videoRef.current.play();
        console.log("✅ Camera started with audio");

        setTimeout(async () => {
          await setupAudioMonitoring();
        }, 1000);
      }
    } catch (err) {
      console.error("Camera error:", err);
      if (err.name === "NotAllowedError" || err.name === "NotFoundError") {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, facingMode: "user" },
          });
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            streamRef.current = stream;
            await videoRef.current.play();
            console.log("✅ Camera started (without audio)");
            setAudioEnabled(false);
          }
        } catch (retryErr) {
          console.error("Camera retry failed:", retryErr);
        }
      }
    }
  };

  // Load session data
  useEffect(() => {
    const loadSession = async () => {
      try {
        const res = await sessionAPI.getById(sessionId);
        const sessionData = res.data.session;
        setSession(sessionData);
        setExam(sessionData.exam);

        const savedAnswers = {};
        if (sessionData.answers) {
          sessionData.answers.forEach((ans) => {
            if (ans.questionId) savedAnswers[ans.questionId] = ans.answer;
          });
        }
        setAnswers(savedAnswers);

        if (sessionData.startedAt && sessionData.exam?.duration) {
          const started = new Date(sessionData.startedAt);
          const now = new Date();
          const elapsed = Math.floor((now - started) / 1000);
          const remaining = Math.max(
            0,
            sessionData.exam.duration * 60 - elapsed,
          );
          setTimeLeft(remaining);

          timerRef.current = setInterval(() => {
            setTimeLeft((prev) => {
              if (prev <= 1) {
                clearInterval(timerRef.current);
                handleSubmitExam();
                return 0;
              }
              return prev - 1;
            });
          }, 1000);
        }

        setLoading(false);
      } catch (err) {
        console.error("Failed to load session:", err);
        navigate("/student/dashboard");
      }
    };

    if (sessionId) loadSession();
  }, [sessionId]);

  // ========== WINDOW FOCUS LOSS HANDLER ==========
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && sessionId) {
        console.log("🔴 Tab switched!");
        
        // Log tab switch
        proctoringAPI.logTabSwitch(sessionId);
        
        // Add to recent violations
        setRecentViolations((prev) => [
          {
            id: Date.now(),
            type: "tab_switch",
            severity: "high",
            message: "Tab switched! Stay on exam tab.",
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ].slice(0, 10));
        
        setProctoringStatus((prev) => ({
          ...prev,
          violations: prev.violations + 1,
          hasFocus: false,
        }));
        
        setShowAlert({
          message: "⚠️ Tab switch detected! Stay on exam tab.",
          type: "bg-red-500",
          timestamp: Date.now(),
        });
        setTimeout(() => setShowAlert(null), 5000);
      } else if (!document.hidden) {
        // Tab is visible again
        setProctoringStatus((prev) => ({
          ...prev,
          hasFocus: true,
        }));
        console.log("🟢 Tab visible again");
      }
    };

    const handleWindowBlur = () => {
      if (sessionId) {
        console.log("🔴 Window focus lost!");
        
        focusLostCount.current += 1;
        
        // Add to recent violations
        setRecentViolations((prev) => [
          {
            id: Date.now(),
            type: "window_focus_lost",
            severity: "medium",
            message: `Window lost focus (${focusLostCount.current})`,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ].slice(0, 10));
        
        setProctoringStatus((prev) => ({
          ...prev,
          violations: prev.violations + 1,
          hasFocus: false,
        }));
        
        // Log to backend
        try {
          proctoringAPI.logAudioViolation(sessionId, {
            type: "window_focus_lost",
            severity: "medium",
            message: "Window lost focus",
            score: 3,
          });
        } catch (err) {
          console.error("Failed to log focus loss:", err);
        }
        
        setShowAlert({
          message: "⚠️ Window lost focus! Stay on exam window.",
          type: "bg-yellow-500",
          timestamp: Date.now(),
        });
        setTimeout(() => setShowAlert(null), 4000);
      }
    };

    const handleWindowFocus = () => {
      if (sessionId) {
        console.log("🟢 Window focus regained");
        setProctoringStatus((prev) => ({
          ...prev,
          hasFocus: true,
        }));
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [sessionId]);

  // ========== PROCTORING CHECK WITH MULTIPLE FACES FIX ==========
 // ========== PROCTORING CHECK WITH FULL DEBUGGING ==========
const performProctoringCheck = async () => {
  if (!modelsLoaded || !videoRef.current) {
    console.log('⏳ Skipping check: models not loaded or no video');
    return;
  }

  try {
    console.log('🔍 === STARTING PROCTORING CHECK ===');
    const faceapiModule = await loadFaceApi();
    const frameImage = captureFrameAsBase64();

    // ✅ DEBUG: Check if video is working
    console.log('📹 Video dimensions:', {
      width: videoRef.current.videoWidth,
      height: videoRef.current.videoHeight,
      readyState: videoRef.current.readyState
    });

    // ===== DETECT ALL FACES =====
    console.log('🔍 Detecting faces...');
    
    const detections = await faceapiModule
      .detectAllFaces(
        videoRef.current,
        new faceapiModule.SsdMobilenetv1Options({
          minConfidence: 0.5  // Lower threshold for better detection
        }),
      )
      .withFaceLandmarks()
      .withFaceDescriptors();

    // ✅ DEBUG: Log raw detection results
    console.log('📊 Raw detection results:', {
      count: detections.length,
      detections: detections.map((d, i) => ({
        faceIndex: i,
        hasLandmarks: !!d.landmarks,
        hasDescriptor: !!d.descriptor,
        box: d.detection ? d.detection.box : null
      }))
    });

    const faceCount = detections.length;
    const hasFace = faceCount > 0;

    console.log(`👤 Face count: ${faceCount}`);

    // ✅ DEBUG: Force multiple faces for testing
    // Uncomment this line to simulate multiple faces
    // const faceCount = 2; // FORCE TESTING

    let faceDescriptor = null;
    let headYaw = 0, headPitch = 0;
    let gazeX = 0, gazeY = 0;

    // Use first face for analysis
    if (hasFace) {
      const detection = detections[0];
      faceDescriptor = Array.from(detection.descriptor);
      const landmarks = detection.landmarks;

      // ===== HEAD POSE CALCULATION =====
      const nose = landmarks.getNose();
      const jawOutline = landmarks.getJawOutline();

      if (nose.length > 0 && jawOutline.length > 0) {
        const noseX = nose[0].x;
        const leftJaw = jawOutline[0].x;
        const rightJaw = jawOutline[jawOutline.length - 1].x;
        const faceCenter = (leftJaw + rightJaw) / 2;

        headYaw = ((noseX - faceCenter) / (rightJaw - leftJaw)) * 60;
        const noseY = nose[0].y;
        const eyeY = (landmarks.getLeftEye()[0]?.y + landmarks.getRightEye()[0]?.y) / 2;
        headPitch = ((noseY - eyeY) / 50) * 30;

        headYaw = Math.min(Math.max(headYaw, -45), 45);
        headPitch = Math.min(Math.max(headPitch, -30), 30);
      }

      // ===== GAZE CALCULATION =====
      const leftEye = landmarks.getLeftEye();
      const rightEye = landmarks.getRightEye();

      if (leftEye.length > 0 && rightEye.length > 0) {
        const leftEyeCenter = {
          x: leftEye.reduce((sum, p) => sum + p.x, 0) / leftEye.length,
          y: leftEye.reduce((sum, p) => sum + p.y, 0) / leftEye.length,
        };
        const rightEyeCenter = {
          x: rightEye.reduce((sum, p) => sum + p.x, 0) / rightEye.length,
          y: rightEye.reduce((sum, p) => sum + p.y, 0) / rightEye.length,
        };

        const leftEyeCorner = leftEye[0];
        const rightEyeCorner = rightEye[rightEye.length - 1];

        gazeX = ((leftEyeCenter.x - leftEyeCorner.x) /
          (rightEyeCorner.x - leftEyeCorner.x) - 0.5) * 40;
        gazeY = ((leftEyeCenter.y - leftEyeCorner.y) / 20) * 30;

        gazeX = Math.min(Math.max(gazeX, -30), 30);
        gazeY = Math.min(Math.max(gazeY, -20), 20);
      }
    }

    const isHeadStable = Math.abs(headYaw) < 40 && Math.abs(headPitch) < 30;

    // ===== UPDATE UI STATUS =====
    setProctoringStatus((prev) => ({
      ...prev,
      faceDetected: hasFace,
      faceCount: faceCount,
      headStable: isHeadStable,
      headYaw: headYaw,
      headPitch: headPitch,
      gazeX: gazeX,
      gazeY: gazeY,
      hasFocus: document.hasFocus(),
    }));

    // ✅ DEBUG: Log face count specifically
    console.log(`📊 Face count: ${faceCount} (hasFace: ${hasFace})`);

    // ===== CHECK VIOLATIONS =====
    let violations = [];
    const now = Date.now();

    // ✅ DEBUG: Check multiple faces condition
    console.log(`🔍 Checking multiple faces: faceCount=${faceCount}, condition=${faceCount > 1}`);

    // ✅ FIX: Multiple faces violation
    if (faceCount > 1) {
      console.log(`🔴 MULTIPLE FACES DETECTED! Count: ${faceCount}`);
      
      violations.push({
        type: "multiple_faces",
        severity: "high",
        score: 10,
        message: `🚨 ${faceCount} faces detected - only you should be visible`,
      });
      
      // ✅ ADD TO RECENT VIOLATIONS
      setRecentViolations((prev) => [
        {
          id: Date.now(),
          type: "multiple_faces",
          severity: "high",
          message: `${faceCount} faces detected!`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ].slice(0, 10));
      
      // ✅ SHOW ALERT
      setShowAlert({
        message: `🚨 Multiple faces detected! (${faceCount} faces)`,
        type: "bg-red-500",
        timestamp: Date.now(),
      });
      setTimeout(() => setShowAlert(null), 5000);
      
      // ✅ INCREMENT VIOLATION COUNT
      setProctoringStatus((prev) => ({
        ...prev,
        violations: prev.violations + 1,
      }));
      
      console.log('✅ Multiple faces violation added to list');
    } else {
      console.log(`✅ Only ${faceCount} face detected - no multiple faces violation`);
    }

    // No Face violation
    if (!hasFace) {
      violations.push({
        type: "no_face",
        severity: "high",
        score: 10,
        message: "❌ No face detected - please look at camera",
      });
    }

    // Head pose violations (only if exactly 1 face)
    if (hasFace && faceCount === 1) {
      if (Math.abs(headYaw) > 15) {
        violations.push({
          type: "head_turned",
          severity: "medium",
          score: 4,
          value: headYaw,
          message: `Head turned ${headYaw > 0 ? "right" : "left"} ${Math.abs(headYaw).toFixed(1)}°`,
        });
      }

      if (Math.abs(headPitch) > 15) {
        violations.push({
          type: "head_tilted",
          severity: "medium",
          score: 4,
          value: headPitch,
          message: `Head tilted ${headPitch > 0 ? "up" : "down"} ${Math.abs(headPitch).toFixed(1)}°`,
        });
      }

      const gazeMagnitude = Math.sqrt(gazeX * gazeX + gazeY * gazeY);
      if (gazeMagnitude > 25) {
        violations.push({
          type: "gaze_off_screen",
          severity: "low",
          score: 3,
          value: gazeMagnitude,
          message: `👀 Eyes looking away from screen`,
        });
      }
    }

    // Window focus lost
    if (!document.hasFocus()) {
      // This is handled by the separate useEffect
    }

    console.log(`📊 Total violations to send: ${violations.length}`);

    // ===== SEND TO BACKEND =====
    try {
      const proctoringData = {
        sessionId,
        liveDescriptor: faceDescriptor || [],
        faceCount,
        headPose: { yaw: headYaw, pitch: headPitch, roll: 0 },
        gazeAngle: { x: gazeX, y: gazeY },
        isFullscreen: !!document.fullscreenElement,
        hasFocus: document.hasFocus(),
        frameImage: frameImage,
        violations: violations,
      };

      console.log('📤 Sending to backend:', {
        sessionId,
        faceCount,
        hasFocus: document.hasFocus(),
        violationsCount: violations.length
      });

      const result = await proctoringAPI.verify(proctoringData);
      console.log('📥 Backend response:', result.data);

      // Update face verification status
      if (result.data.identityVerified !== undefined) {
        setProctoringStatus((prev) => ({
          ...prev,
          faceVerified: result.data.identityVerified,
          faceConfidence: result.data.identityConfidence || 0,
          violations: result.data.violations || prev.violations,
        }));

        // Face mismatch
        if (result.data.identityVerified === false) {
          console.log("🔴 FACE MISMATCH DETECTED BY BACKEND!");
          // ... face mismatch handling
        }
      }

      if (result.data.violations > 0) {
        setProctoringStatus((prev) => ({
          ...prev,
          violations: result.data.violations,
        }));
      }
    } catch (backendErr) {
      console.warn('Backend proctoring check failed:', backendErr.message);
    }

    console.log('🔍 === PROCTORING CHECK COMPLETE ===');

  } catch (err) {
    console.error("❌ Proctoring check failed:", err);
  }
};
  // ========== END PROCTORING CHECK ==========

  // Start periodic proctoring
  useEffect(() => {
    if (!modelsLoaded || !sessionId) return;
    setTimeout(performProctoringCheck, 2000);
    proctoringIntervalRef.current = setInterval(performProctoringCheck, 3000);
    return () => {
      if (proctoringIntervalRef.current)
        clearInterval(proctoringIntervalRef.current);
    };
  }, [modelsLoaded, sessionId]);

  // Keep audio context alive
  useEffect(() => {
    const keepAlive = setInterval(() => {
      if (audioMonitorRef.current?.audioContext) {
        const ctx = audioMonitorRef.current.audioContext;
        if (ctx.state === "suspended") {
          console.log("🔄 Audio context suspended, resuming...");
          ctx.resume().catch((err) => console.warn("Failed to resume:", err));
        }
      }
    }, 5000);

    return () => clearInterval(keepAlive);
  }, [audioEnabled]);

  const handleSaveAnswer = async (questionId, answer) => {
    if (!questionId) return;
    try {
      await sessionAPI.submitAnswer(sessionId, questionId, answer);
      setAnswers((prev) => ({ ...prev, [questionId]: answer }));
    } catch (err) {
      console.error("Failed to save answer:", err);
    }
  };

  const handleSubmitExam = async () => {
    if (submitting) return;
    setSubmitting(true);
    stopAudioMonitoring();
    try {
      if (session && session.student && user) {
        const sessionStudentId = String(session.student._id || session.student);
        const currentUserId = String(user._id || user.id || user._id);
        console.debug(
          "Submitting exam — session student:",
          sessionStudentId,
          "current user:",
          currentUserId,
        );
        if (sessionStudentId !== currentUserId) {
          showToast(
            "error",
            "Cannot submit",
            `You are not the student for this session (session student: ${sessionStudentId})`,
          );
          setSubmitting(false);
          return;
        }
      }

      await sessionAPI.complete(sessionId);
      showToast("success", "Exam submitted successfully!");
      navigate("/student/dashboard");
    } catch (err) {
      console.error("Failed to submit exam:", err);
      showToast(
        "error",
        "Error submitting exam",
        err.response?.data?.message || err.message || "",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAudio = () => {
    if (audioEnabled) {
      stopAudioMonitoring();
      setAudioEnabled(false);
    } else {
      setAudioEnabled(true);
      setupAudioMonitoring();
    }
  };

  const getAudioLevelColor = (level) => {
    if (level > -30) return "bg-red-500";
    if (level > -50) return "bg-yellow-500";
    if (level > -70) return "bg-green-500";
    return "bg-gray-500";
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  const currentQuestion = exam?.questions?.[currentQuestionIndex];
  const currentAnswer = currentQuestion?._id
    ? answers[currentQuestion._id] || ""
    : "";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900">
      {/* Proctoring Status Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700/50 shadow-lg">
        <div className="px-4 py-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Face Detection Status */}
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                  proctoringStatus.faceDetected
                    ? "bg-green-500/20 text-green-400 border border-green-500/30"
                    : "bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse"
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>
                  {proctoringStatus.faceDetected
                    ? proctoringStatus.faceCount > 1
                      ? `⚠️ ${proctoringStatus.faceCount} Faces`
                      : "Face Detected"
                    : "No Face"}
                </span>
              </div>

              {/* ✅ Face Verification Status */}
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                  proctoringStatus.faceVerified
                    ? "bg-green-500/20 text-green-400 border border-green-500/30"
                    : proctoringStatus.faceDetected
                    ? "bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse"
                    : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>
                  {proctoringStatus.faceVerified
                    ? "✅ Face Verified"
                    : proctoringStatus.faceDetected
                    ? "❌ Face Mismatch!"
                    : "No Face"}
                </span>
                {proctoringStatus.faceConfidence > 0 && (
                  <span className="text-[10px] opacity-70">
                    ({Math.round(proctoringStatus.faceConfidence * 100)}%)
                  </span>
                )}
              </div>

              {/* ✅ Window Focus Status */}
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                  proctoringStatus.hasFocus
                    ? "bg-green-500/20 text-green-400 border border-green-500/30"
                    : "bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse"
                }`}
              >
                <Monitor className="w-3 h-3" />
                <span>
                  {proctoringStatus.hasFocus ? "Focus OK" : "Focus Lost!"}
                </span>
              </div>

              {/* Head Stability */}
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                  proctoringStatus.headStable
                    ? "bg-green-500/20 text-green-400 border border-green-500/30"
                    : "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30"
                }`}
              >
                <Monitor className="w-3 h-3" />
                <span>
                  {proctoringStatus.headStable ? "Head Stable" : "Head Movement"}
                </span>
              </div>

              {/* Head Pose Values */}
              {proctoringStatus.faceDetected && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                  <span>Yaw: {proctoringStatus.headYaw?.toFixed(1) || 0}°</span>
                  <span className="text-slate-600">|</span>
                  <span>
                    Pitch: {proctoringStatus.headPitch?.toFixed(1) || 0}°
                  </span>
                </div>
              )}

              {/* Gaze Values */}
              {proctoringStatus.faceDetected && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  <Eye className="w-3 h-3" />
                  <span>
                    Gaze: ({proctoringStatus.gazeX?.toFixed(1) || 0},{" "}
                    {proctoringStatus.gazeY?.toFixed(1) || 0})
                  </span>
                </div>
              )}

              {/* Audio Status with Meter */}
              <div className="flex items-center gap-2">
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                    audioEnabled
                      ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                      : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                  }`}
                >
                  {audioEnabled ? (
                    <Mic className="w-3 h-3" />
                  ) : (
                    <MicOff className="w-3 h-3" />
                  )}
                  <span>{audioEnabled ? "Audio Active" : "Audio Off"}</span>
                </div>

                {audioEnabled && (
                  <div className="flex items-center gap-1.5">
                    <div className="w-20 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-100 ${getAudioLevelColor(
                          audioLevel
                        )}`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, ((audioLevel + 100) / 100) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {Math.round(audioLevel)} dB
                    </span>
                    {audioLevel > -30 && (
                      <Volume2 className="w-3 h-3 text-red-400 animate-pulse" />
                    )}
                  </div>
                )}
              </div>

              {/* Violation Counter */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30">
                <Eye className="w-3 h-3" />
                <span>
                  Violations:{" "}
                  {proctoringStatus.violations + proctoringStatus.audioViolations}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={toggleAudio}
                className={`p-1.5 rounded-lg transition-all duration-200 ${
                  audioEnabled
                    ? "bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 border border-blue-500/30"
                    : "bg-slate-700/50 text-slate-400 hover:bg-slate-600/50 border border-slate-600"
                }`}
                title={
                  audioEnabled
                    ? "Disable audio monitoring"
                    : "Enable audio monitoring"
                }
              >
                {audioEnabled ? (
                  <Mic className="w-4 h-4" />
                ) : (
                  <MicOff className="w-4 h-4" />
                )}
              </button>

              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800/50 border border-slate-700">
                <Camera
                  className={`w-3.5 h-3.5 ${
                    modelsLoaded ? "text-green-400" : "text-yellow-400"
                  }`}
                />
                <span className="text-[11px] text-slate-300 font-medium">
                  {modelsLoaded ? "Proctoring Active" : "Loading..."}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Violations */}
          {recentViolations.length > 0 && (
            <div className="mt-2 pt-2 border-t border-slate-700/50">
              <div className="flex items-center gap-2 text-[10px] text-slate-400 mb-1">
                <AlertTriangle className="w-3 h-3" />
                <span>Recent violations:</span>
              </div>
              <div className="flex gap-2 overflow-x-auto">
                {recentViolations.map((v) => (
                  <div
                    key={v.id}
                    className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${
                      v.severity === "high" ||
                      v.type === "face_mismatch" ||
                      v.type === "multiple_faces" ||
                      v.type === "tab_switch"
                        ? "bg-red-500/20 text-red-400"
                        : v.severity === "medium"
                        ? "bg-yellow-500/20 text-yellow-400"
                        : "bg-blue-500/20 text-blue-400"
                    }`}
                  >
                    {v.message || v.type.replace(/_/g, " ")}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {showAlert && (
        <div
          className={`fixed top-14 left-1/2 transform -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg animate-pulse ${showAlert.type} text-white max-w-[90%] text-center`}
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{showAlert.message}</span>
          </div>
        </div>
      )}

      <div className="fixed bottom-4 right-4 z-50 group">
        <div className="relative w-56 h-42 rounded-xl overflow-hidden border-2 border-blue-500/50 shadow-2xl bg-slate-800 transition-all duration-300 hover:scale-105 hover:border-blue-400">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5">
            <div className="flex justify-between items-center text-[10px] text-white">
              <span className="flex items-center gap-1">
                <div
                  className={`w-1.5 h-1.5 rounded-full ${
                    proctoringStatus.faceVerified
                      ? "bg-green-500 animate-pulse"
                      : proctoringStatus.faceDetected
                      ? "bg-red-500 animate-pulse"
                      : "bg-red-500"
                  }`}
                />
                {proctoringStatus.faceVerified
                  ? "Face Verified"
                  : proctoringStatus.faceDetected
                  ? proctoringStatus.faceCount > 1
                    ? `${proctoringStatus.faceCount} Faces!`
                    : "Face Mismatch!"
                  : "No Face"}
              </span>
              {audioEnabled && audioLevel > -40 && (
                <span className="flex items-center gap-1 text-red-400">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  Recording
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 pt-20">
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 mb-6">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-xl font-bold text-white">{exam?.title}</h1>
              <p className="text-slate-400 text-sm">{exam?.description}</p>
            </div>
            <div className="text-right">
              <p className="text-slate-400 text-xs">Time Remaining</p>
              <p
                className={`text-3xl font-bold ${
                  timeLeft < 60 ? "text-red-400" : "text-blue-400"
                } font-mono`}
              >
                {formatTime(timeLeft || 0)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
          <div className="mb-6">
            <div className="flex justify-between text-sm text-slate-400 mb-2">
              <span>
                Question {currentQuestionIndex + 1} of{" "}
                {exam?.questions?.length}
              </span>
              <span>Points: {currentQuestion?.points || 0}</span>
            </div>
            <div className="w-full bg-slate-700 rounded-full h-2">
              <div
                className="bg-gradient-to-r from-blue-500 to-purple-600 h-2 rounded-full transition-all duration-300"
                style={{
                  width: `${
                    ((currentQuestionIndex + 1) / (exam?.questions?.length || 1)) *
                    100
                  }%`,
                }}
              />
            </div>
          </div>

          <h3 className="text-xl font-semibold text-white mb-6">
            {currentQuestion?.text}
          </h3>

          {currentQuestion?.type === "multiple-choice" &&
            currentQuestion?.options && (
              <div className="space-y-3">
                {currentQuestion.options.map((option) => (
                  <label
                    key={option.id}
                    className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all duration-200 ${
                      currentAnswer === String(option.id)
                        ? "bg-blue-500/20 border border-blue-500/50 shadow-lg"
                        : "bg-slate-700/30 border border-slate-600 hover:bg-slate-700/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="question"
                      value={option.id}
                      checked={currentAnswer === String(option.id)}
                      onChange={(e) => {
                        if (currentQuestion?._id) {
                          handleSaveAnswer(currentQuestion._id, e.target.value);
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion._id]: e.target.value,
                          }));
                        }
                      }}
                      className="w-4 h-4 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                    />
                    <span className="text-slate-300">{option.text}</span>
                  </label>
                ))}
              </div>
            )}

          {currentQuestion?.type === "writing" && (
            <textarea
              value={currentAnswer}
              onChange={(e) => {
                if (currentQuestion?._id) {
                  setAnswers((prev) => ({
                    ...prev,
                    [currentQuestion._id]: e.target.value,
                  }));
                }
              }}
              onBlur={() =>
                currentQuestion?._id &&
                handleSaveAnswer(currentQuestion._id, currentAnswer)
              }
              placeholder="Type your answer here..."
              rows={6}
              className="w-full p-3 bg-slate-700/30 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
            />
          )}

          {currentQuestion?.type === "coding" && (
            <textarea
              value={currentAnswer}
              onChange={(e) => {
                if (currentQuestion?._id) {
                  setAnswers((prev) => ({
                    ...prev,
                    [currentQuestion._id]: e.target.value,
                  }));
                }
              }}
              onBlur={() =>
                currentQuestion?._id &&
                handleSaveAnswer(currentQuestion._id, currentAnswer)
              }
              placeholder="Write your code here..."
              rows={8}
              className="w-full p-3 bg-slate-700/30 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-sm"
            />
          )}
        </div>

        <div className="flex justify-between mt-6 gap-4">
          <button
            onClick={() => {
              if (currentQuestion?._id)
                handleSaveAnswer(currentQuestion._id, currentAnswer);
              if (currentQuestionIndex > 0)
                setCurrentQuestionIndex((prev) => prev - 1);
            }}
            disabled={currentQuestionIndex === 0}
            className="px-6 py-2.5 rounded-lg bg-slate-700 text-white font-medium disabled:opacity-50 hover:bg-slate-600 transition-all duration-200 disabled:cursor-not-allowed"
          >
            ← Previous
          </button>

          <button
            onClick={() => {
              if (currentQuestionIndex + 1 === exam?.questions?.length) {
                handleSubmitExam();
              } else {
                if (currentQuestion?._id)
                  handleSaveAnswer(currentQuestion._id, currentAnswer);
                setCurrentQuestionIndex((prev) => prev + 1);
              }
            }}
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-blue-500 to-purple-600 text-white font-medium disabled:opacity-50 transition-all duration-200 hover:shadow-lg hover:shadow-blue-500/25 disabled:cursor-not-allowed"
          >
            {currentQuestionIndex + 1 === exam?.questions?.length
              ? "Submit Exam →"
              : "Next →"}
          </button>
        </div>
      </div>
    </div>
  );
}