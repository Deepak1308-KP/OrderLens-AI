import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  Camera,
  Crop,
  FileEdit,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { api, formatError, resolveMediaUrl } from '../lib/api'

export default function ScanOrderPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const [samples, setSamples] = useState([])
  const [loadingSamples, setLoadingSamples] = useState(true)

  const [selectedFile, setSelectedFile] = useState(null)
  const [selectedSample, setSelectedSample] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [sourceType, setSourceType] = useState('upload')

  const [rotation, setRotation] = useState(0)
  const [enhanceReadability, setEnhanceReadability] = useState(true)
  const [cropEnabled, setCropEnabled] = useState(false)
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 })

  const [cameraModalOpen, setCameraModalOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [failedJobId, setFailedJobId] = useState(null)

  useEffect(() => {
    api
      .get('/api/ai/samples')
      .then((res) => setSamples(res.data || []))
      .catch(() => {})
      .finally(() => setLoadingSamples(false))
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl)
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
      }
    }
  }, [previewUrl])

  const handleFilePicked = (file, type = 'upload') => {
    if (!file) return
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
    setSelectedFile(file)
    setSelectedSample(null)
    setSourceType(type)
    setPreviewUrl(URL.createObjectURL(file))
    setRotation(0)
    setCropEnabled(false)
    setError('')
    setFailedJobId(null)
  }

  const handleSampleSelect = (sample) => {
    if (previewUrl && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
    setSelectedFile(null)
    setSelectedSample(sample)
    setSourceType('sample')
    setPreviewUrl(resolveMediaUrl(sample.image_url))
    setRotation(0)
    setCropEnabled(false)
    setError('')
    setFailedJobId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openLiveCamera = async () => {
    setCameraError('')
    setCameraModalOpen(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API unavailable in this browser. Using file camera picker instead.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
    } catch (err) {
      setCameraError(err.message || 'Could not access camera.')
    }
  }

  const closeLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraModalOpen(false)
  }

  const capturePhotoFromVideo = () => {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], `camera_order_${Date.now()}.jpg`, { type: 'image/jpeg' })
        handleFilePicked(file, 'camera')
      }
      closeLiveCamera()
    }, 'image/jpeg', 0.92)
  }

  const handleProcessOrder = async () => {
    if (!selectedFile && !selectedSample) {
      setError('Please upload a handwritten order photo or pick one from the sample gallery.')
      return
    }
    setSubmitting(true)
    setError('')
    setFailedJobId(null)

    const formData = new FormData()
    if (selectedFile) {
      formData.append('file', selectedFile)
    } else if (selectedSample) {
      formData.append('sample_id', selectedSample.id)
    }
    formData.append('source_type', sourceType)
    formData.append('rotation_degrees', String(rotation))
    formData.append('enhance_readability', String(enhanceReadability))
    if (cropEnabled) {
      formData.append('crop_json', JSON.stringify(crop))
    }

    try {
      const { data } = await api.post('/api/ai/process-order', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      if (data.status === 'failed') {
        setError(data.error_message || 'AI handwriting recognition failed.')
        setFailedJobId(data.job_id)
        return
      }
      navigate(`/review/${data.job_id}`)
    } catch (err) {
      setError(formatError(err, 'Failed to process order image.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Scan Handwritten Order
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Capture with your camera, upload an order photo, adjust framing, and run Gemini Vision extraction.
          </p>
        </div>

        <button
          onClick={() => navigate('/review/manual')}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 self-start sm:self-auto"
        >
          <FileEdit className="h-4 w-4 text-emerald-700" />
          Manual Order Entry
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-rose-800">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">AI Recognition Notice</p>
              <p className="text-xs mt-0.5">{error}</p>
            </div>
          </div>
          <button
            onClick={() => navigate(failedJobId ? `/review/${failedJobId}` : '/review/manual')}
            className="rounded-xl bg-rose-700 hover:bg-rose-800 text-white px-4 py-2 text-xs font-semibold shrink-0"
          >
            Continue with Manual Entry
          </button>
        </div>
      )}

      {/* Upload / Preview Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Capture & Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card space-y-4">
            <h2 className="text-sm font-bold text-slate-900">1. Choose Input Source</h2>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0], 'upload')}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0], 'camera')}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 p-5 transition-all text-center"
              >
                <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="text-xs font-bold text-slate-900">Upload Order Image</div>
                <div className="text-[11px] text-slate-500">JPG, PNG, WEBP up to 10MB</div>
              </button>

              <button
                type="button"
                onClick={openLiveCamera}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/30 hover:border-emerald-600 hover:bg-emerald-50 p-5 transition-all text-center"
              >
                <div className="h-10 w-10 rounded-xl bg-emerald-900 text-white flex items-center justify-center">
                  <Camera className="h-5 w-5 text-emerald-300" />
                </div>
                <div className="text-xs font-bold text-slate-900">Use Camera</div>
                <div className="text-[11px] text-slate-500">Snap paper slip live</div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="sm:hidden w-full rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700"
            >
              Open Native Phone Camera App
            </button>
          </div>

          {/* Image Prep Controls */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-emerald-700" />
                2. Prepare Image Readability
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rotate Left
              </button>
              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate Right
              </button>
            </div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-semibold text-slate-800">Crop Order Area</div>
                <div className="text-[11px] text-slate-500">Trim background desk or extra notes</div>
              </div>
              <button
                type="button"
                disabled={!previewUrl}
                onClick={() => setCropEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  cropEnabled
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                {cropEnabled ? 'Crop Active' : 'Enable Crop'}
              </button>
            </div>

            {cropEnabled && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Left Margin ({Math.round(crop.x * 100)}%)</span>
                    <input
                      type="range"
                      min="0"
                      max="0.4"
                      step="0.02"
                      value={crop.x}
                      onChange={(e) => {
                        const x = parseFloat(e.target.value)
                        setCrop((c) => ({ ...c, x, w: Math.min(c.w, 1 - x) }))
                      }}
                      className="w-full accent-emerald-700"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Top Margin ({Math.round(crop.y * 100)}%)</span>
                    <input
                      type="range"
                      min="0"
                      max="0.4"
                      step="0.02"
                      value={crop.y}
                      onChange={(e) => {
                        const y = parseFloat(e.target.value)
                        setCrop((c) => ({ ...c, y, h: Math.min(c.h, 1 - y) }))
                      }}
                      className="w-full accent-emerald-700"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Width ({Math.round(crop.w * 100)}%)</span>
                    <input
                      type="range"
                      min="0.3"
                      max={1 - crop.x}
                      step="0.02"
                      value={crop.w}
                      onChange={(e) => setCrop((c) => ({ ...c, w: parseFloat(e.target.value) }))}
                      className="w-full accent-emerald-700"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Height ({Math.round(crop.h * 100)}%)</span>
                    <input
                      type="range"
                      min="0.3"
                      max={1 - crop.y}
                      step="0.02"
                      value={crop.h}
                      onChange={(e) => setCrop((c) => ({ ...c, h: parseFloat(e.target.value) }))}
                      className="w-full accent-emerald-700"
                    />
                  </label>
                </div>
              </div>
            )}

            <label className="flex items-center justify-between pt-1 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-slate-800">Auto-Enhance Handwriting Contrast</div>
                <div className="text-[11px] text-slate-500">Applies OpenCV CLAHE &amp; ink sharpening</div>
              </div>
              <input
                type="checkbox"
                checked={enhanceReadability}
                onChange={(e) => setEnhanceReadability(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-800"
              />
            </label>

            <button
              type="button"
              disabled={submitting || !previewUrl}
              onClick={handleProcessOrder}
              className="w-full rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 text-white py-3 text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing Handwriting with Gemini Vision…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-emerald-300" />
                  <span>Process Handwritten Order</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Image Preview */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-card flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              {selectedSample ? `Preview: ${selectedSample.title}` : 'Order Image Preview'}
            </h2>
            {rotation !== 0 && (
              <span className="text-xs font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md">
                Rotated {rotation}°
              </span>
            )}
          </div>

          <div className="flex-1 min-h-[340px] rounded-2xl bg-slate-100/80 border border-slate-200/70 flex items-center justify-center overflow-hidden relative p-4">
            {previewUrl ? (
              <div className="relative inline-block max-w-full max-h-[480px]">
                <img
                  src={previewUrl}
                  alt="Handwritten order preview"
                  style={{ transform: `rotate(${rotation}deg)` }}
                  className="max-h-[440px] w-auto object-contain rounded-lg shadow-sm transition-transform duration-200"
                />
                {cropEnabled && (
                  <div
                    className="absolute border-2 border-emerald-500 bg-emerald-500/10 pointer-events-none rounded"
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.w * 100}%`,
                      height: `${crop.h * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="text-center max-w-xs">
                <div className="h-12 w-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3">
                  <ImagePlus className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">No image selected yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Upload a handwritten note, capture from camera, or pick any sample order below.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sample Handwritten Order Gallery */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Sample Handwritten Order Gallery</h2>
            <p className="text-xs text-slate-500">
              Test AI recognition, abbreviation handling, missing sizes, and unreadable detection instantly.
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full self-start">
            {samples.length} Realistic Samples
          </span>
        </div>

        {loadingSamples ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-52 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {samples.map((sample) => {
              const isSelected = selectedSample?.id === sample.id
              return (
                <motion.button
                  key={sample.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  onClick={() => handleSampleSelect(sample)}
                  className={`text-left rounded-2xl border overflow-hidden transition-all flex flex-col ${
                    isSelected
                      ? 'border-emerald-700 ring-2 ring-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200 bg-white hover:border-emerald-400'
                  }`}
                >
                  <div className="h-36 w-full bg-slate-100 overflow-hidden border-b border-slate-100">
                    <img
                      src={resolveMediaUrl(sample.image_url)}
                      alt={sample.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 line-clamp-1">{sample.title}</div>
                      <div className="text-[11px] text-emerald-800 font-medium mt-0.5">{sample.handwriting_style}</div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{sample.description}</p>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {sample.highlights.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </motion.button>
              )
            })}
          </div>
        )}
      </div>

      {/* Live Camera Modal */}
      {cameraModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Capture Handwritten Order</span>
              <button onClick={closeLiveCamera} className="p-1 text-slate-500 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              {cameraError ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-800 space-y-3">
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      closeLiveCamera()
                      cameraInputRef.current?.click()
                    }}
                    className="rounded-lg bg-emerald-900 text-white px-3 py-2 font-semibold"
                  >
                    Use Device File / Camera Picker
                  </button>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    className="w-full rounded-xl bg-black aspect-[4/3] object-cover"
                  />
                  <button
                    type="button"
                    onClick={capturePhotoFromVideo}
                    className="w-full rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white py-3 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Camera className="h-4 w-4" />
                    Capture Photo
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
