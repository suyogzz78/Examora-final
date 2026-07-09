import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useFaceApi } from '../hooks/useFaceApi';
import { Camera, CheckCircle, Loader } from 'lucide-react';

export default function FaceRegistration() {
  const navigate = useNavigate();
  const { user, registerFace } = useAuthStore();
  const {
    isReady,
    isLoading,
    error,
    videoRef,
    startCamera,
    stopCamera,
    capturePhoto,
  } = useFaceApi();

  const [captureError, setCaptureError] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    if (isReady) {
      startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isReady, startCamera, stopCamera]);

  const handleCapture = async () => {
    setCapturing(true);
    setCaptureError(null);
    
    try {
      const frameBase64 = await capturePhoto();
      if (!frameBase64) {
        setCaptureError('Failed to capture image');
        return;
      }
      
      await registerFace(frameBase64);
      setCaptured(true);
      
    } catch (err) {
      console.error('Capture error:', err);
      setCaptureError(err.response?.data?.message || 'Failed to register face');
    } finally {
      setCapturing(false);
    }
  };

  const handleConfirm = async () => {
    setNavigating(true);
    navigate(user?.role === 'admin' ? '/admin/dashboard' : '/student/dashboard');
  };

  const skipForTesting = () => {
    navigate(user?.role === 'admin' ? '/admin/dashboard' : '/student/dashboard');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <div className="bg-slate-900/80 backdrop-blur border border-slate-800 rounded-2xl p-8">
          <div className="flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-electric to-blue-700 flex items-center justify-center">
              <Camera className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-syne font-bold text-white">Face Registration</h1>
          </div>

          <p className="text-slate-400 mb-6">
            Register your face for secure exam authentication. Position your face in the center of the frame.
          </p>

          <div className="text-xs text-slate-500 mb-4 p-2 bg-slate-800/50 rounded">
            Status: {isLoading ? 'Loading face models...' : isReady ? 'Camera ready' : 'Initializing...'}
          </div>

          {(captureError || error) && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
              <p className="text-red-400 text-sm">{captureError || error}</p>
            </div>
          )}

          {!captured ? (
            <div className="space-y-6">
              <div className="relative bg-black rounded-xl overflow-hidden aspect-video border border-slate-700">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                  style={{ transform: 'scaleX(-1)' }}
                />
                {!isReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70">
                    <Loader className="w-8 h-8 text-electric animate-spin mb-2" />
                    <p className="text-white text-sm">Loading camera...</p>
                  </div>
                )}
              </div>

              <button
                onClick={handleCapture}
                disabled={!isReady || capturing || isLoading}
                className="w-full py-3 rounded-lg bg-gradient-to-r from-electric to-blue-600 text-white font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {capturing ? <Loader className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
                {capturing ? 'Capturing...' : 'Capture Face'}
              </button>

              <button onClick={skipForTesting} className="w-full py-3 rounded-lg bg-yellow-500/20 text-yellow-400 border border-yellow-500/50 font-semibold">
                Skip Face Registration (Testing Only)
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                <p className="text-green-400 font-semibold flex items-center gap-2">
                  <CheckCircle className="w-5 h-5" />
                  Face captured and sent to Python!
                </p>
                <p className="text-green-300/70 text-sm mt-1">Your face is being registered with KNN.</p>
              </div>

              <button onClick={handleConfirm} disabled={navigating} className="w-full py-3 rounded-lg bg-gradient-to-r from-electric to-blue-600 text-white font-semibold">
                {navigating ? 'Processing...' : 'Continue to Dashboard'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}