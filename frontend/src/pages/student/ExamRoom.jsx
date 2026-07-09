// frontend/src/components/ExamRoom.jsx (UPDATED with Tailwind)

import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { sessionAPI, proctoringAPI } from '../../api/services';
<<<<<<< HEAD
import AudioMonitor from '../../services/AudioMonitor';
import { 
  AlertTriangle, Camera, Shield, Eye, Monitor, 
  Mic, MicOff, Volume2, VolumeX, Headphones 
} from 'lucide-react';
=======
import { AlertTriangle, Camera, Shield, Eye, Monitor } from 'lucide-react';
import { showToast } from '../../hooks/useToast';
>>>>>>> b187926d (examora frontend: all features pushed all at once)

// Load face-api dynamically
let faceapi;
const loadFaceApi = async () => {
  if (!faceapi) {
    faceapi = await import('face-api.js');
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
    headStable: true,
    violations: 0,
    audioViolations: 0
  });
  const [showAlert, setShowAlert] = useState(null);
<<<<<<< HEAD
  const [recentViolations, setRecentViolations] = useState([]);
  
=======

>>>>>>> b187926d (examora frontend: all features pushed all at once)
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const proctoringIntervalRef = useRef(null);
  const audioMonitorRef = useRef(null);

  // Capture current video frame as base64
  const captureFrameAsBase64 = () => {
    if (!videoRef.current || !videoRef.current.videoWidth) return null;
    
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.5);
  };

  // ========== AUDIO MONITORING SETUP ==========
  const setupAudioMonitoring = async () => {
    if (!audioEnabled) return;
    
    try {
      audioMonitorRef.current = new AudioMonitor();
      const started = await audioMonitorRef.current.start();
      
      if (started) {
        console.log('✅ Audio monitoring active');
        
        // Listen to audio level for UI
        audioMonitorRef.current.on('AudioLevel', (data) => {
          setAudioLevel(data.average);
        });
        
        // Listen for violations
        audioMonitorRef.current.on('Violation', async (violation) => {
          console.log('🔊 Audio violation:', violation);
          
          // Add to recent violations for UI
          setRecentViolations(prev => [{
            id: Date.now(),
            type: violation.type,
            severity: violation.severity,
            message: violation.message,
            timestamp: new Date().toLocaleTimeString()
          }, ...prev].slice(0, 5));
          
          // Update status
          setProctoringStatus(prev => ({
            ...prev,
            audioViolations: prev.audioViolations + 1,
            violations: prev.violations + 1
          }));
          
          setAudioViolations(prev => [...prev, violation]);
          
          // Log to backend
          try {
            await proctoringAPI.logAudioViolation(sessionId, violation);
          } catch (err) {
            console.error('Failed to log audio violation:', err);
          }
          
          // Show alert
          const severityColors = {
            high: 'bg-red-500',
            medium: 'bg-yellow-500',
            low: 'bg-blue-500'
          };
          setShowAlert({
            message: violation.message,
            type: severityColors[violation.severity] || 'bg-yellow-500',
            timestamp: Date.now()
          });
          setTimeout(() => setShowAlert(null), 5000);
        });
      }
    } catch (err) {
      console.error('Failed to setup audio monitoring:', err);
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
        const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';

        await Promise.all([
          faceapiModule.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapiModule.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapiModule.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);

        console.log('✅ Face-api models loaded');
        setModelsLoaded(true);
        startCamera();
      } catch (err) {
        console.error('Failed to load face-api:', err);
      }
    };

    initFaceApi();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (timerRef.current) clearInterval(timerRef.current);
      if (proctoringIntervalRef.current) clearInterval(proctoringIntervalRef.current);
      stopAudioMonitoring();
    };
  }, []);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' }
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        await videoRef.current.play();
        console.log('✅ Camera started');
        
        await setupAudioMonitoring();
      }
    } catch (err) {
      console.error('Camera error:', err);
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
          sessionData.answers.forEach(ans => {
            if (ans.questionId) savedAnswers[ans.questionId] = ans.answer;
          });
        }
        setAnswers(savedAnswers);

        if (sessionData.startedAt && sessionData.exam?.duration) {
          const started = new Date(sessionData.startedAt);
          const now = new Date();
          const elapsed = Math.floor((now - started) / 1000);
          const remaining = Math.max(0, (sessionData.exam.duration * 60) - elapsed);
          setTimeLeft(remaining);

          timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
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
        console.error('Failed to load session:', err);
        navigate('/student/dashboard');
      }
    };

    if (sessionId) loadSession();
  }, [sessionId]);

  // Proctoring check
  const performProctoringCheck = async () => {
    if (!modelsLoaded || !videoRef.current) return;

    try {
      const faceapiModule = await loadFaceApi();
<<<<<<< HEAD
      const frameImage = captureFrameAsBase64();
      
=======

>>>>>>> b187926d (examora frontend: all features pushed all at once)
      const detection = await faceapiModule
        .detectSingleFace(videoRef.current, new faceapiModule.SsdMobilenetv1Options())
        .withFaceLandmarks()
        .withFaceDescriptor();

      const hasFace = !!detection;
      let faceDescriptor = null;
      let headYaw = 0, headPitch = 0;

      if (detection) {
        faceDescriptor = Array.from(detection.descriptor);
<<<<<<< HEAD
=======

>>>>>>> b187926d (examora frontend: all features pushed all at once)
        const landmarks = detection.landmarks;
        const nose = landmarks.getNose();
        const jawOutline = landmarks.getJawOutline();

        if (nose.length > 0 && jawOutline.length > 0) {
          const noseX = nose[0].x;
          const leftJaw = jawOutline[0].x;
          const rightJaw = jawOutline[jawOutline.length - 1].x;
          headYaw = ((noseX - ((leftJaw + rightJaw) / 2)) / (rightJaw - leftJaw)) * 60;
          headPitch = ((nose[0].y - (landmarks.getLeftEye()[0]?.y || 0)) / 50) * 30;
        }
<<<<<<< HEAD
      }
      
      const isHeadStable = Math.abs(headYaw) < 30 && Math.abs(headPitch) < 25;
      const faceCount = hasFace ? 1 : 0;
      
      setProctoringStatus(prev => ({
        ...prev,
=======

        console.log(`📊 Face detected - Head Yaw: ${headYaw.toFixed(1)}°, Pitch: ${headPitch.toFixed(1)}°`);
      }

      const isHeadStable = Math.abs(headYaw) < 30 && Math.abs(headPitch) < 25;
      const faceCount = hasFace ? 1 : 0;

      setProctoringStatus({
>>>>>>> b187926d (examora frontend: all features pushed all at once)
        faceDetected: hasFace,
        headStable: isHeadStable,
<<<<<<< HEAD
      }));
      
      const result = await proctoringAPI.verify(
        faceDescriptor,
        { yaw: headYaw, pitch: headPitch, roll: 0 },
        { x: 0, y: 0 },
        faceCount,
        sessionId,
        frameImage
      );
      
=======
        gazeNormal: true,
        violations: 0
      });

      const proctoringData = {
        sessionId,
        liveDescriptor: faceDescriptor,
        faceCount,
        headPose: { yaw: headYaw, pitch: headPitch, roll: 0 },
        gazeAngle: { x: 0, y: 0 },
        isFullscreen: !!document.fullscreenElement,
        hasFocus: document.hasFocus()
      };

      const result = await proctoringAPI.verify(proctoringData);

>>>>>>> b187926d (examora frontend: all features pushed all at once)
      if (result.data.violations > 0) {
        setProctoringStatus(prev => ({ ...prev, violations: result.data.violations }));
        setShowAlert({
          message: `⚠️ ${result.data.violationTypes?.join(', ') || 'Proctoring violation'}`,
          type: 'bg-yellow-500',
          timestamp: Date.now()
        });
        setTimeout(() => setShowAlert(null), 5000);
      }
    } catch (err) {
      console.error('Proctoring check failed:', err);
    }
  };

  // Start periodic proctoring
  useEffect(() => {
    if (!modelsLoaded || !sessionId) return;
<<<<<<< HEAD
    
    setTimeout(performProctoringCheck, 2000);
    proctoringIntervalRef.current = setInterval(performProctoringCheck, 3000);
    
=======
    setTimeout(performProctoringCheck, 2000);
    proctoringIntervalRef.current = setInterval(performProctoringCheck, 15000);
>>>>>>> b187926d (examora frontend: all features pushed all at once)
    return () => {
      if (proctoringIntervalRef.current) clearInterval(proctoringIntervalRef.current);
    };
  }, [modelsLoaded, sessionId]);

  // Tab switch detection
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && sessionId) {
        proctoringAPI.logTabSwitch(sessionId);
        setShowAlert({ 
          message: '⚠️ Tab switch detected! Stay on exam tab.',
          type: 'bg-red-500',
          timestamp: Date.now()
        });
        setTimeout(() => setShowAlert(null), 5000);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [sessionId]);

  const handleSaveAnswer = async (questionId, answer) => {
    if (!questionId) return;
    try {
      await sessionAPI.submitAnswer(sessionId, questionId, answer);
      setAnswers(prev => ({ ...prev, [questionId]: answer }));
    } catch (err) {
      console.error('Failed to save answer:', err);
    }
  };

  const handleSubmitExam = async () => {
    if (submitting) return;
    setSubmitting(true);
    stopAudioMonitoring();
    try {
      // Debug: ensure the logged-in user matches the session student
      if (session && session.student && user) {
        const sessionStudentId = String(session.student._id || session.student);
        const currentUserId = String(user._id || user.id || user._id);
        console.debug('Submitting exam — session student:', sessionStudentId, 'current user:', currentUserId);
        if (sessionStudentId !== currentUserId) {
          showToast('error', 'Cannot submit', `You are not the student for this session (session student: ${sessionStudentId})`);
          setSubmitting(false);
          return;
        }
      }

      await sessionAPI.complete(sessionId);
      showToast('success', 'Exam submitted successfully!');
      navigate('/student/dashboard');
    } catch (err) {
      console.error('Failed to submit exam:', err);
      showToast('error', 'Error submitting exam', err.response?.data?.message || err.message || '');
    } finally {
      setSubmitting(false);
    }
  };

<<<<<<< HEAD
  const toggleAudio = () => {
    if (audioEnabled) {
      stopAudioMonitoring();
      setAudioEnabled(false);
    } else {
      setAudioEnabled(true);
      setupAudioMonitoring();
    }
  };
=======
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-400">Loading exam...</div>
      </div>
    );
  }
>>>>>>> b187926d (examora frontend: all features pushed all at once)

  // Helper function to get audio level color
  const getAudioLevelColor = (level) => {
    if (level > -30) return 'bg-red-500';
    if (level > -50) return 'bg-yellow-500';
    if (level > -70) return 'bg-green-500';
    return 'bg-gray-500';
  };

  // Format time helper
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  const currentQuestion = exam?.questions?.[currentQuestionIndex];
  const currentAnswer = currentQuestion?._id ? answers[currentQuestion._id] || '' : '';

  return (
    // ExamRoom is intentionally always dark — this is a focused exam environment
    <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900">
<<<<<<< HEAD
      {/* Proctoring Status Bar - Modern Tailwind Design */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700/50 shadow-lg">
        <div className="px-4 py-2">
          <div className="flex items-center justify-between gap-2">
            {/* Left side - Status indicators */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Face Status */}
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                proctoringStatus.faceDetected 
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                  : 'bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse'
              }`}>
                <Shield className="w-3 h-3" />
                <span>{proctoringStatus.faceDetected ? 'Face Detected' : 'No Face'}</span>
              </div>
              
              {/* Head Stability */}
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                proctoringStatus.headStable 
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                  : 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
              }`}>
                <Monitor className="w-3 h-3" />
                <span>{proctoringStatus.headStable ? 'Head Stable' : 'Head Movement'}</span>
              </div>
              
              {/* Audio Status with Meter */}
              <div className="flex items-center gap-2">
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                  audioEnabled 
                    ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' 
                    : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                }`}>
                  {audioEnabled ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                  <span>{audioEnabled ? 'Audio Active' : 'Audio Off'}</span>
                </div>
                
                {/* Audio Level Meter */}
                {audioEnabled && (
                  <div className="flex items-center gap-1.5">
                    <div className="w-20 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-100 ${getAudioLevelColor(audioLevel)}`}
                        style={{ width: `${Math.min(100, Math.max(0, (audioLevel + 100) / 100 * 100))}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">{Math.round(audioLevel)} dB</span>
                    {audioLevel > -30 && (
                      <Volume2 className="w-3 h-3 text-red-400 animate-pulse" />
                    )}
                  </div>
                )}
              </div>
              
              {/* Violation Counter */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30">
                <Eye className="w-3 h-3" />
                <span>Violations: {proctoringStatus.violations + proctoringStatus.audioViolations}</span>
              </div>
            </div>
            
            {/* Right side - Controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={toggleAudio}
                className={`p-1.5 rounded-lg transition-all duration-200 ${
                  audioEnabled 
                    ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 border border-blue-500/30' 
                    : 'bg-slate-700/50 text-slate-400 hover:bg-slate-600/50 border border-slate-600'
                }`}
                title={audioEnabled ? 'Disable audio monitoring' : 'Enable audio monitoring'}
              >
                {audioEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
              
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800/50 border border-slate-700">
                <Camera className={`w-3.5 h-3.5 ${modelsLoaded ? 'text-green-400' : 'text-yellow-400'}`} />
                <span className="text-[11px] text-slate-300 font-medium">
                  {modelsLoaded ? 'Proctoring Active' : 'Loading...'}
                </span>
              </div>
            </div>
          </div>
          
          {/* Recent Violations Dropdown */}
          {recentViolations.length > 0 && (
            <div className="mt-2 pt-2 border-t border-slate-700/50">
              <div className="flex items-center gap-2 text-[10px] text-slate-400 mb-1">
                <AlertTriangle className="w-3 h-3" />
                <span>Recent violations:</span>
              </div>
              <div className="flex gap-2 overflow-x-auto">
                {recentViolations.map(v => (
                  <div key={v.id} className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${
                    v.severity === 'high' ? 'bg-red-500/20 text-red-400' :
                    v.severity === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                    'bg-blue-500/20 text-blue-400'
                  }`}>
                    {v.message}
                  </div>
                ))}
              </div>
            </div>
          )}
=======

      {/* Proctoring Status Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-slate-900/95 border-b border-slate-700 px-4 py-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs ${
              proctoringStatus.faceDetected ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
            }`}>
              <Shield className="w-3 h-3" />
              <span>{proctoringStatus.faceDetected ? 'Face OK' : 'No Face'}</span>
            </div>

            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs ${
              proctoringStatus.headStable ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
            }`}>
              <Monitor className="w-3 h-3" />
              <span>{proctoringStatus.headStable ? 'Head Stable' : 'Head Movement'}</span>
            </div>

            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full text-xs bg-blue-500/20 text-blue-400">
              <Eye className="w-3 h-3" />
              <span>Violations: {proctoringStatus.violations}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Camera className={`w-4 h-4 ${modelsLoaded ? 'text-green-400' : 'text-yellow-400'}`} />
            <span className="text-xs text-slate-300">
              {modelsLoaded ? 'Proctoring Active' : 'Loading...'}
            </span>
          </div>
>>>>>>> b187926d (examora frontend: all features pushed all at once)
        </div>
      </div>

      {/* Floating Alert Banner */}
      {showAlert && (
<<<<<<< HEAD
        <div className={`fixed top-14 left-1/2 transform -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-lg animate-pulse ${showAlert.type} text-white`}>
          <div className="flex items-center gap-2 text-sm font-medium">
=======
        <div className="fixed top-12 left-1/2 transform -translate-x-1/2 z-50 bg-yellow-500 text-slate-900 px-4 py-2 rounded-lg shadow-lg">
          <div className="flex items-center gap-2">
>>>>>>> b187926d (examora frontend: all features pushed all at once)
            <AlertTriangle className="w-4 h-4" />
            <span>{showAlert.message}</span>
          </div>
        </div>
      )}

      {/* Camera Preview */}
      <div className="fixed bottom-4 right-4 z-50 group">
        <div className="relative w-56 h-42 rounded-xl overflow-hidden border-2 border-blue-500/50 shadow-2xl bg-slate-800 transition-all duration-300 hover:scale-105 hover:border-blue-400">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5">
            <div className="flex justify-between items-center text-[10px] text-white">
              <span className="flex items-center gap-1">
                <div className={`w-1.5 h-1.5 rounded-full ${proctoringStatus.faceDetected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
                {proctoringStatus.faceDetected ? 'Face Detected' : 'No Face'}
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

      {/* Main Content */}
<<<<<<< HEAD
      <div className="p-6 pt-20">
        {/* Exam Header */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 mb-6">
=======
      <div className="p-6 pt-14">

        {/* Exam header */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 mb-6">
>>>>>>> b187926d (examora frontend: all features pushed all at once)
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-xl font-bold text-white">{exam?.title}</h1>
              <p className="text-slate-400 text-sm">{exam?.description}</p>
            </div>
            <div className="text-right">
              <p className="text-slate-400 text-xs">Time Remaining</p>
              <p className={`text-3xl font-bold ${timeLeft < 60 ? 'text-red-400' : 'text-blue-400'} font-mono`}>
                {formatTime(timeLeft || 0)}
              </p>
            </div>
          </div>
        </div>

<<<<<<< HEAD
        {/* Question Section */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
          {/* Progress Bar */}
          <div className="mb-6">
=======
        {/* Question card */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
          <div className="mb-4">
>>>>>>> b187926d (examora frontend: all features pushed all at once)
            <div className="flex justify-between text-sm text-slate-400 mb-2">
              <span>Question {currentQuestionIndex + 1} of {exam?.questions?.length}</span>
              <span>Points: {currentQuestion?.points || 0}</span>
            </div>
<<<<<<< HEAD
            <div className="w-full bg-slate-700 rounded-full h-2">
              <div 
                className="bg-gradient-to-r from-blue-500 to-purple-600 h-2 rounded-full transition-all duration-300" 
                style={{ width: `${((currentQuestionIndex + 1) / (exam?.questions?.length || 1)) * 100}%` }} 
              />
            </div>
          </div>
          
          {/* Question Text */}
          <h3 className="text-xl font-semibold text-white mb-6">{currentQuestion?.text}</h3>
          
          {/* Answer Options */}
          {currentQuestion?.type === 'multiple-choice' && currentQuestion?.options && (
            <div className="space-y-3">
              {currentQuestion.options.map((option, idx) => (
                <label 
                  key={option.id} 
                  className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all duration-200 ${
                    currentAnswer === String(option.id) 
                      ? 'bg-blue-500/20 border border-blue-500/50 shadow-lg' 
                      : 'bg-slate-700/30 border border-slate-600 hover:bg-slate-700/50'
                  }`}
=======
            <div className="w-full bg-slate-700 rounded-full h-1.5">
              <div
                className="bg-blue-500 h-1.5 rounded-full transition-all"
                style={{ width: `${((currentQuestionIndex + 1) / (exam?.questions?.length || 1)) * 100}%` }}
              />
            </div>
          </div>

          <h3 className="text-lg font-semibold text-white mb-4">{currentQuestion?.text}</h3>

          {currentQuestion?.type === 'multiple-choice' && currentQuestion?.options && (
            <div className="space-y-2">
              {currentQuestion.options.map((option) => (
                <label
                  key={option.id}
                  className="flex items-center gap-3 p-3 bg-slate-700/30 rounded-lg cursor-pointer hover:bg-slate-700/50 transition-colors"
>>>>>>> b187926d (examora frontend: all features pushed all at once)
                >
                  <input
                    type="radio"
                    name="question"
                    value={option.id}
                    checked={currentAnswer === String(option.id)}
                    onChange={(e) => {
                      if (currentQuestion?._id) {
                        handleSaveAnswer(currentQuestion._id, e.target.value);
                        setAnswers(prev => ({ ...prev, [currentQuestion._id]: e.target.value }));
                      }
                    }}
                    className="w-4 h-4 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                  />
                  <span className="text-slate-300">{option.text}</span>
                </label>
              ))}
            </div>
          )}

          {currentQuestion?.type === 'writing' && (
            <textarea
              value={currentAnswer}
              onChange={(e) => {
                if (currentQuestion?._id) {
                  setAnswers(prev => ({ ...prev, [currentQuestion._id]: e.target.value }));
                }
              }}
              onBlur={() => currentQuestion?._id && handleSaveAnswer(currentQuestion._id, currentAnswer)}
              placeholder="Type your answer here..."
<<<<<<< HEAD
              rows={6}
              className="w-full p-3 bg-slate-700/30 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
            />
          )}
          
          {currentQuestion?.type === 'coding' && (
            <textarea
              value={currentAnswer}
              onChange={(e) => {
                if (currentQuestion?._id) {
                  setAnswers(prev => ({ ...prev, [currentQuestion._id]: e.target.value }));
                }
              }}
              onBlur={() => currentQuestion?._id && handleSaveAnswer(currentQuestion._id, currentAnswer)}
              placeholder="Write your code here..."
              rows={8}
              className="w-full p-3 bg-slate-700/30 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-sm"
=======
              className="w-full p-3 bg-slate-700/30 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none min-h-[150px] resize-none"
>>>>>>> b187926d (examora frontend: all features pushed all at once)
            />
          )}
        </div>

<<<<<<< HEAD
        {/* Navigation Buttons */}
        <div className="flex justify-between mt-6 gap-4">
=======
        {/* Navigation */}
        <div className="flex justify-between mt-6">
>>>>>>> b187926d (examora frontend: all features pushed all at once)
          <button
            onClick={() => {
              if (currentQuestion?._id) handleSaveAnswer(currentQuestion._id, currentAnswer);
              if (currentQuestionIndex > 0) setCurrentQuestionIndex(prev => prev - 1);
            }}
            disabled={currentQuestionIndex === 0}
<<<<<<< HEAD
            className="px-6 py-2.5 rounded-lg bg-slate-700 text-white font-medium disabled:opacity-50 hover:bg-slate-600 transition-all duration-200 disabled:cursor-not-allowed"
=======
            className="px-5 py-2 rounded-lg bg-slate-700 text-white disabled:opacity-50 hover:bg-slate-600 transition-colors"
>>>>>>> b187926d (examora frontend: all features pushed all at once)
          >
            ← Previous
          </button>

          <button
            onClick={() => {
              if (currentQuestionIndex + 1 === exam?.questions?.length) {
                handleSubmitExam();
              } else {
                if (currentQuestion?._id) handleSaveAnswer(currentQuestion._id, currentAnswer);
                setCurrentQuestionIndex(prev => prev + 1);
              }
            }}
            disabled={submitting}
<<<<<<< HEAD
            className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-blue-500 to-purple-600 text-white font-medium disabled:opacity-50 transition-all duration-200 hover:shadow-lg hover:shadow-blue-500/25 disabled:cursor-not-allowed"
=======
            className="px-5 py-2 rounded-lg bg-gradient-to-r from-blue-500 to-purple-600 text-white font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
>>>>>>> b187926d (examora frontend: all features pushed all at once)
          >
            {currentQuestionIndex + 1 === exam?.questions?.length ? 'Submit Exam →' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}