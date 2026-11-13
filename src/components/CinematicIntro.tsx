import React, { useState, useEffect, useRef, useCallback } from "react"

const SESSION_STORAGE_KEY = "forgeeval_intro_seen"

export const hasSeenIntro = (): boolean => {
  try {
    return sessionStorage.getItem(SESSION_STORAGE_KEY) === "true"
  } catch {
    return false
  }
}

export const markIntroAsSeen = (): void => {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, "true")
  } catch {
    // sessionStorage might be restricted in some environments
  }
}

interface CinematicIntroProps {
  onComplete: () => void
  videoSrc?: string
}

export const CinematicIntro: React.FC<CinematicIntroProps> = ({
  onComplete,
  videoSrc = "/forgeeval-intro.mp4",
}) => {
  const [isFading, setIsFading] = useState<boolean>(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const completedRef = useRef<boolean>(false)
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const safetyTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  const handleFinish = useCallback(
    (immediate = false) => {
      if (completedRef.current) return
      markIntroAsSeen()

      if (safetyTimeoutRef.current) {
        clearTimeout(safetyTimeoutRef.current)
        safetyTimeoutRef.current = null
      }

      if (immediate) {
        completedRef.current = true
        if (fadeTimeoutRef.current) {
          clearTimeout(fadeTimeoutRef.current)
          fadeTimeoutRef.current = null
        }
        if (videoRef.current) {
          videoRef.current.pause()
        }
        onComplete()
        return
      }

      // Smooth fade transition into the landing page
      setIsFading(true)
      fadeTimeoutRef.current = setTimeout(() => {
        completedRef.current = true
        if (videoRef.current) {
          videoRef.current.pause()
        }
        onComplete()
      }, 700)
    },
    [onComplete],
  )

  useEffect(() => {
    // Respect user's motion preference
    if (typeof window !== "undefined") {
      try {
        const motionQuery = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        )
        if (motionQuery.matches) {
          handleFinish(true)
          return
        }
      } catch {
        // Fallback if matchMedia is not supported
      }
    }

    const video = videoRef.current
    if (video) {
      video.muted = true
      video.defaultMuted = true

      const playPromise = video.play()
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn("Autoplay prevented or video playback error:", err)
          handleFinish(true)
        })
      }
    }

    // Safety watchdog: ensure user is never blocked if video stalls or fails to end
    safetyTimeoutRef.current = setTimeout(() => {
      handleFinish(true)
    }, 6000)

    return () => {
      if (fadeTimeoutRef.current) clearTimeout(fadeTimeoutRef.current)
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
    }
  }, [handleFinish])

  const handleVideoEnded = () => {
    handleFinish(false)
  }

  const handleVideoError = (
    e: React.SyntheticEvent<HTMLVideoElement, Event>,
  ) => {
    console.warn("Intro video error encountered:", e)
    handleFinish(true)
  }

  return (
    <div
      className={`fixed inset-0 z-[100] w-screen h-screen overflow-hidden bg-[#08090B] flex items-center justify-center transition-opacity duration-700 ease-out select-none ${
        isFading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      role="region"
      aria-label="ForgeEval Cinematic Intro"
    >
      {/* Edge-to-edge Video */}
      <video
        ref={videoRef}
        src={videoSrc}
        autoPlay
        muted
        playsInline
        preload="auto"
        controls={false}
        disablePictureInPicture
        onEnded={handleVideoEnded}
        onError={handleVideoError}
        className="w-full h-full object-cover pointer-events-none"
      />

      {/* Minimal Elegant SKIP INTRO in bottom-right corner */}
      <div className="absolute bottom-6 right-6 sm:bottom-8 sm:right-8 z-10 pointer-events-auto">
        <button
          type="button"
          onClick={() => handleFinish(true)}
          className="group flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-[#292D32] bg-[#111316]/75 hover:bg-[#181B1F]/90 backdrop-blur-md text-[#92979D] hover:text-[#F5F5F2] hover:border-[#FF6A1A]/60 transition-all duration-200 cursor-pointer font-mono text-xs tracking-wider uppercase focus:outline-none focus:ring-1 focus:ring-[#FF6A1A]/50 active:scale-[0.98]"
          aria-label="Skip Intro"
        >
          <span>Skip Intro</span>
          <span className="text-[#FF6A1A] group-hover:translate-x-0.5 transition-transform duration-150">
            &rarr;
          </span>
        </button>
      </div>
    </div>
  )
}

export default CinematicIntro
