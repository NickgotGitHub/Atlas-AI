"use client"

import { ModelSelector } from "@/components/common/model-selector/base"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { getModelInfo } from "@/lib/models"
import { isSupabaseEnabled } from "@/lib/supabase/config"
import { cn } from "@/lib/utils"
import {
  ArrowUpIcon,
  CheckIcon,
  FileArrowUpIcon,
  FileTextIcon,
  MicrophoneIcon,
  PaperclipIcon,
  PlayIcon,
  StopIcon,
  XIcon,
} from "@phosphor-icons/react"
import { AnimatePresence, motion } from "motion/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { ButtonSearch } from "./button-search"
import { PopoverContentAuth } from "./popover-content-auth"

type ChatInputProps = {
  value: string
  onValueChange: (value: string) => void
  onSend: () => void
  isSubmitting?: boolean
  hasMessages?: boolean
  files: File[]
  onFileUpload: (files: File[]) => void
  onFileRemove: (file: File) => void
  onSuggestion: (suggestion: string) => void
  hasSuggestions?: boolean
  onSelectModel: (model: string) => void
  selectedModel: string
  isUserAuthenticated: boolean
  stop: () => void
  status?: "submitted" | "streaming" | "ready" | "error"
  setEnableSearch: (enabled: boolean) => void
  enableSearch: boolean
  quotedText?: { text: string; messageId: string } | null
}

type ChatState = "idle" | "focused" | "typing" | "thinking" | "voice"

type UploadType = "file" | "image" | "video"

const SUGGESTIONS = [
  "What makes a great holiday destination?",
  "Explain a complex topic simply",
  "What's the future of technology?",
]

const VOICE_HEIGHTS = [16, 4, 11, 11, 7, 13, 12, 15, 5, 5, 8, 11, 10, 4, 16, 15]

const ACCEPTED_UPLOADS =
  ".txt,.md,image/jpeg,image/png,image/gif,image/webp,image/svg,image/heic,image/heif"

function CircleBtn({
  onClick,
  children,
  ariaLabel,
  disabled = false,
}: {
  onClick?: () => void
  children: React.ReactNode
  ariaLabel: string
  disabled?: boolean
}) {
  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      whileHover={disabled ? undefined : { scale: 1.07 }}
      whileTap={disabled ? undefined : { scale: 0.93 }}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full border bg-white transition-opacity",
        disabled && "cursor-not-allowed opacity-50"
      )}
      style={{ borderColor: "#dee4ee" }}
    >
      {children}
    </motion.button>
  )
}

function ThinkingDots() {
  return (
    <div className="flex h-6 items-center gap-1.5 px-1">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="size-1.5 rounded-full bg-[#8796af]"
          animate={{ y: [0, -5, 0] }}
          transition={{
            duration: 0.9,
            repeat: Infinity,
            delay: i * 0.18,
            ease: "easeInOut",
          }}
        />
      ))}
    </div>
  )
}

function VoiceWaveform() {
  return (
    <div className="flex h-6 items-center gap-0.5">
      {Array.from({ length: 10 }).map((_, i) => (
        <div
          key={`u-${i}`}
          className="h-0.5 w-0.5 shrink-0 rounded-[10px] bg-[#dee4ee]"
        />
      ))}
      {VOICE_HEIGHTS.map((height, i) => (
        <motion.div
          key={`r-${i}`}
          className="w-0.5 shrink-0 rounded-[10px] bg-[#3b82f6]"
          style={{ height }}
          animate={{ height: [height * 0.35, height, height * 0.55, height * 0.8, height * 0.35] }}
          transition={{
            duration: 1.1 + (i % 4) * 0.15,
            repeat: Infinity,
            ease: "easeInOut",
            delay: (i % 9) * 0.07,
          }}
        />
      ))}
    </div>
  )
}

function DropZoneContent() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="flex flex-col items-center justify-center gap-3 px-4 py-8"
    >
      <div className="rounded-full bg-white p-3 shadow-sm">
        <FileArrowUpIcon className="size-6 text-[#64748b]" />
      </div>
      <p className="text-center text-sm leading-5 tracking-tight text-[#8796af]">
        Drop your files here
      </p>
    </motion.div>
  )
}

function SuggestionChip({
  text,
  onClick,
  delay = 0,
}: {
  text: string
  onClick: () => void
  delay?: number
}) {
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
      transition={{
        duration: 0.28,
        delay,
        type: "spring",
        stiffness: 280,
        damping: 26,
      }}
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="flex h-9 shrink-0 items-center rounded-lg border bg-white px-2.5 py-2"
      style={{ borderColor: "#dee4ee" }}
    >
      <span className="whitespace-nowrap text-sm leading-5 tracking-tight text-[#020617]">
        {text}
      </span>
    </motion.button>
  )
}

function getUploadType(file: File): UploadType {
  if (file.type.startsWith("image/")) return "image"
  if (file.type.startsWith("video/")) return "video"
  return "file"
}

function fileKey(file: File, index: number) {
  return `${file.name}-${file.lastModified}-${file.size}-${index}`
}

function fileBadge(file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() || "file"
  return ext.slice(0, 4)
}

function FileThumbnail({
  file,
  onRemove,
}: {
  file: File
  onRemove: () => void
}) {
  const type = getUploadType(file)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (type === "file") {
      setPreviewUrl(null)
      return
    }

    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file, type])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.75, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.75, y: 10 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="relative size-20 shrink-0 overflow-hidden rounded-xl"
      style={{ background: type === "file" ? "white" : "transparent" }}
    >
      {type === "file" ? (
        <>
          <div className="flex size-full items-center justify-center">
            <div className="relative flex h-11 w-10 items-center justify-center rounded-lg border bg-white">
              <FileTextIcon className="size-6 text-[#94a3b8]" />
              <span className="absolute -bottom-2 rounded bg-[#3873ff] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none text-white">
                {fileBadge(file)}
              </span>
            </div>
          </div>
          <div
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{ border: "1.5px solid #e2e8f0" }}
          />
        </>
      ) : (
        <>
          {previewUrl ? (
            // Object URLs are generated at runtime; next/image is not a fit here.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={file.name}
              className="absolute inset-0 size-full rounded-xl object-cover"
              src={previewUrl}
            />
          ) : null}
          {type === "video" ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="rounded-full bg-white/80 p-1.5">
                <PlayIcon className="size-3 text-[#94a3b8]" weight="fill" />
              </div>
            </div>
          ) : null}
          <div
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{ border: "1.5px solid #e2e8f0" }}
          />
        </>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-1.5 right-1.5 z-10 flex size-4 items-center justify-center rounded-full bg-white/70"
        aria-label={`Remove ${file.name}`}
      >
        <XIcon className="size-2.5 text-[#94A3B8]" />
      </button>
    </motion.div>
  )
}

export function ChatInput({
  value,
  onValueChange,
  onSend,
  isSubmitting,
  files,
  onFileUpload,
  onFileRemove,
  hasSuggestions,
  onSelectModel,
  selectedModel,
  isUserAuthenticated,
  stop,
  status,
  setEnableSearch,
  enableSearch,
  quotedText,
}: ChatInputProps) {
  const modelConfig = getModelInfo(selectedModel)
  const hasSearchSupport = Boolean(modelConfig?.webSearch)
  const hasVisionSupport = Boolean(modelConfig?.vision)

  const [isFocused, setIsFocused] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isVoiceMode, setIsVoiceMode] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragCountRef = useRef(0)

  const isOnlyWhitespace = (text: string) => !/[^\s]/.test(text)
  const hasText = !isOnlyWhitespace(value)
  const hasFiles = files.length > 0
  const isThinking =
    isSubmitting || status === "submitted" || status === "streaming"
  const canUpload = isSupabaseEnabled && hasVisionSupport && isUserAuthenticated
  const canDrop = canUpload && !isThinking && !isVoiceMode

  const chatState: ChatState = isVoiceMode
    ? "voice"
    : isThinking
      ? "thinking"
      : hasText
        ? "typing"
        : isFocused
          ? "focused"
          : "idle"

  const showSuggestions =
    Boolean(hasSuggestions) && chatState === "idle" && !hasText && !hasFiles

  useEffect(() => {
    const ta = textareaRef.current
    if (!ta || isVoiceMode) return
    ta.style.height = "auto"
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`
  }, [value, isVoiceMode])

  useEffect(() => {
    if (!hasSearchSupport && enableSearch) {
      setEnableSearch(false)
    }
  }, [hasSearchSupport, enableSearch, setEnableSearch])

  const handleSend = useCallback(() => {
    if (isSubmitting) {
      return
    }

    if (status === "streaming") {
      stop()
      return
    }

    if (isOnlyWhitespace(value)) {
      return
    }

    setIsVoiceMode(false)
    onSend()
  }, [isSubmitting, onSend, status, stop, value])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (isSubmitting) {
        e.preventDefault()
        return
      }

      if (e.key === "Enter" && status === "streaming") {
        e.preventDefault()
        return
      }

      if (e.key === "Enter" && isVoiceMode) {
        e.preventDefault()
        return
      }

      if (e.key === "Enter" && !e.shiftKey) {
        if (isOnlyWhitespace(value)) {
          return
        }

        e.preventDefault()
        handleSend()
      }
    },
    [isSubmitting, status, value, isVoiceMode, handleSend]
  )

  const handlePaste = useCallback(
    async (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return

      const hasImageContent = Array.from(items).some((item) =>
        item.type.startsWith("image/")
      )

      if (!isUserAuthenticated && hasImageContent) {
        e.preventDefault()
        return
      }

      if (isUserAuthenticated && hasImageContent) {
        const imageFiles: File[] = []

        for (const item of Array.from(items)) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile()
            if (file) {
              const newFile = new File(
                [file],
                `pasted-image-${Date.now()}.${file.type.split("/")[1]}`,
                { type: file.type }
              )
              imageFiles.push(newFile)
            }
          }
        }

        if (imageFiles.length > 0) {
          onFileUpload(imageFiles)
        }
      }
      // Text pasting will work by default for everyone
    },
    [isUserAuthenticated, onFileUpload]
  )

  const handleAttach = useCallback(() => {
    if (!canUpload) return
    fileInputRef.current?.click()
  }, [canUpload])

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files
      if (!fileList?.length) return
      onFileUpload(Array.from(fileList))
      e.target.value = ""
      setIsFocused(true)
      requestAnimationFrame(() => textareaRef.current?.focus())
    },
    [onFileUpload]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      dragCountRef.current = 0
      setIsDragging(false)
      if (!canDrop) return

      const dropped = Array.from(e.dataTransfer.files ?? [])
      if (dropped.length === 0) return
      onFileUpload(dropped)
      setIsFocused(true)
      requestAnimationFrame(() => textareaRef.current?.focus())
    },
    [canDrop, onFileUpload]
  )

  const handleDragEnter = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!canDrop) return
      e.preventDefault()
      dragCountRef.current += 1
      setIsDragging(true)
    },
    [canDrop]
  )

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragCountRef.current -= 1
    if (dragCountRef.current <= 0) {
      dragCountRef.current = 0
      setIsDragging(false)
    }
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!canDrop) return
    e.preventDefault()
  }, [canDrop])

  const handleVoiceCancel = useCallback(() => {
    setIsVoiceMode(false)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }, [])

  const handleVoiceAccept = useCallback(() => {
    if (isThinking || isSubmitting) return
    if (!isOnlyWhitespace(value)) {
      handleSend()
      return
    }

    setIsVoiceMode(false)
    onValueChange("Voice message")
    requestAnimationFrame(() => onSend())
  }, [handleSend, isSubmitting, isThinking, onSend, onValueChange, value])

  const handleSuggestion = useCallback(
    (text: string) => {
      onValueChange(text)
      setIsVoiceMode(false)
      requestAnimationFrame(() => textareaRef.current?.focus())
    },
    [onValueChange]
  )

  const ringColor = isDragging || isVoiceMode
    ? "#3b82f6"
    : chatState === "focused" || chatState === "typing"
      ? "#94a3b8"
      : "#e2e8f0"

  const ringWidth = isDragging || chatState === "focused" || chatState === "typing" || isVoiceMode
    ? 2
    : 1
  const borderRadius = hasFiles ? 16 : 100
  const backgroundColor =
    chatState === "idle" ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.2)"
  const backdropBlur = chatState === "idle" ? "1.95px" : "5px"
  const innerShadow =
    chatState === "idle"
      ? "inset 3px 3px 0.5px -3.5px rgba(255,255,255,0.5),inset 2px 2px 1px -2px #b3b3b3,inset -2px -2px 1px -2px #b3b3b3,inset 0px 0px 0px 1px #999,inset 0px 0px 22px 0px rgba(242,242,242,0.5)"
      : "inset 0px 0px 14px 0px rgba(255,255,255,0.35)"

  useEffect(() => {
    if (quotedText) {
      const quoted = quotedText.text
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")
      onValueChange(value ? `${value}\n\n${quoted}\n\n` : `${quoted}\n\n`)

      requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotedText, onValueChange])

  return (
    <div className="relative flex w-full flex-col gap-3 px-2 pb-3 sm:pb-4">
      <AnimatePresence>
        {showSuggestions ? (
          <motion.div
            key="suggestions"
            initial="hidden"
            animate="show"
            exit="hidden"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
            className="flex flex-wrap items-center gap-2"
          >
            {SUGGESTIONS.map((suggestion, index) => (
              <SuggestionChip
                key={suggestion}
                text={suggestion}
                delay={index * 0.06}
                onClick={() => handleSuggestion(suggestion)}
              />
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <motion.div
        layout
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => {
          if (!isThinking && !isVoiceMode && !isDragging) {
            textareaRef.current?.focus()
          }
        }}
        animate={{
          borderRadius,
          boxShadow: `0 0 0 ${ringWidth}px ${ringColor}, ${innerShadow}`,
          backgroundColor,
        }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        style={{
          backdropFilter: `blur(${backdropBlur})`,
          position: "relative",
          cursor: "text",
        }}
        className="flex w-full flex-col overflow-hidden"
      >
        <AnimatePresence>
          {isDragging ? (
            <motion.div
              key="drag-border"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="pointer-events-none absolute inset-0 rounded-[inherit]"
              style={{ border: "2px dashed #3b82f6" }}
            />
          ) : null}
        </AnimatePresence>

        <AnimatePresence>{isDragging ? <DropZoneContent /> : null}</AnimatePresence>

        <AnimatePresence>
          {hasFiles && !isDragging ? (
            <motion.div
              key="thumbnails"
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="flex flex-wrap items-start gap-2 px-4 pt-4"
            >
              {files.map((file, index) => (
                <FileThumbnail
                  key={fileKey(file, index)}
                  file={file}
                  onRemove={() => onFileRemove(file)}
                />
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {!isDragging ? (
          <>
            <div className="flex items-center gap-2 p-4">
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <AnimatePresence mode="wait">
                  {isVoiceMode ? (
                    <motion.div
                      key="voice-wave"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={{ duration: 0.18 }}
                    >
                      <VoiceWaveform />
                    </motion.div>
                  ) : isThinking && !hasText ? (
                    <motion.div
                      key="thinking-inline"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      <ThinkingDots />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="textarea"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="w-full"
                    >
                      <textarea
                        ref={textareaRef}
                        value={value}
                        onChange={(e) => onValueChange(e.target.value)}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        onKeyDown={handleKeyDown}
                        onPaste={handlePaste}
                        rows={1}
                        placeholder="Ask Atlas AI..."
                        disabled={isThinking}
                        className="w-full resize-none border-none bg-transparent p-0 text-[14px] leading-5 tracking-tight text-[#020617] outline-none placeholder:text-[#8796af]"
                        style={{
                          overflowY: "auto",
                          minHeight: hasText ? "20px" : "24px",
                          maxHeight: "120px",
                          fontSize: hasText ? "14px" : "16px",
                          lineHeight: hasText ? "20px" : "24px",
                          letterSpacing: hasText ? "-0.084px" : "-0.176px",
                        }}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <AnimatePresence>
                  {!isVoiceMode && !isThinking ? (
                    <motion.div
                      key="attach-btn"
                      initial={{ opacity: 0, scale: 0.75 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.75 }}
                      transition={{ duration: 0.15 }}
                    >
                      {!hasVisionSupport ? (
                        <Popover>
                          <PopoverTrigger asChild>
                            <div>
                              <CircleBtn ariaLabel="Add files">
                                <PaperclipIcon className="size-[18px] text-[#111625]" />
                              </CircleBtn>
                            </div>
                          </PopoverTrigger>
                          <PopoverContent className="p-2 text-sm" side="top">
                            This model does not support file uploads.
                            <br />
                            Please select another model.
                          </PopoverContent>
                        </Popover>
                      ) : !isSupabaseEnabled ? (
                        <Popover>
                          <PopoverTrigger asChild>
                            <div>
                              <CircleBtn ariaLabel="Add files">
                                <PaperclipIcon className="size-[18px] text-[#111625]" />
                              </CircleBtn>
                            </div>
                          </PopoverTrigger>
                          <PopoverContent className="p-2 text-sm" side="top">
                            File uploads are not configured.
                            <br />
                            Enable Supabase to use attachments.
                          </PopoverContent>
                        </Popover>
                      ) : !isUserAuthenticated ? (
                        <Popover>
                          <PopoverTrigger asChild>
                            <div>
                              <CircleBtn ariaLabel="Add files">
                                <PaperclipIcon className="size-[18px] text-[#111625]" />
                              </CircleBtn>
                            </div>
                          </PopoverTrigger>
                          <PopoverContentAuth />
                        </Popover>
                      ) : (
                        <>
                          <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            accept={ACCEPTED_UPLOADS}
                            className="hidden"
                            onChange={handleFileChange}
                          />
                          <CircleBtn ariaLabel="Add files" onClick={handleAttach}>
                            <PaperclipIcon className="size-[18px] text-[#111625]" />
                          </CircleBtn>
                        </>
                      )}
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence mode="wait">
                  {isThinking ? null : isVoiceMode ? (
                    <motion.div
                      key="voice-cancel"
                      initial={{ opacity: 0, scale: 0.75, rotate: -30 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.75, rotate: 30 }}
                      transition={{ type: "spring", stiffness: 340, damping: 22 }}
                    >
                      <CircleBtn
                        ariaLabel="Cancel voice input"
                        onClick={handleVoiceCancel}
                      >
                        <XIcon className="size-[18px] text-[#CBD5E1]" />
                      </CircleBtn>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="mic"
                      initial={{ opacity: 0, scale: 0.75 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.75 }}
                      transition={{ duration: 0.15 }}
                    >
                      <CircleBtn
                        ariaLabel="Voice input"
                        onClick={() => setIsVoiceMode(true)}
                        disabled={isThinking}
                      >
                        <MicrophoneIcon className="size-[18px] text-[#111625]" />
                      </CircleBtn>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence mode="wait">
                  {isThinking ? (
                    <motion.div
                      key="stop"
                      initial={{ opacity: 0, scale: 0.65, rotate: -20 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.65, rotate: 20 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22 }}
                    >
                      <CircleBtn ariaLabel="Stop response" onClick={stop}>
                        <StopIcon className="size-[18px] text-[#94A3B8]" />
                      </CircleBtn>
                    </motion.div>
                  ) : isVoiceMode ? (
                    <motion.div
                      key="voice-send"
                      initial={{ opacity: 0, scale: 0.65 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.65 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22 }}
                    >
                      <CircleBtn
                        ariaLabel="Use voice message"
                        onClick={handleVoiceAccept}
                      >
                        <CheckIcon className="size-[18px] text-[#22C55E]" />
                      </CircleBtn>
                    </motion.div>
                  ) : hasText ? (
                    <motion.button
                      key="send"
                      type="button"
                      initial={{ opacity: 0, scale: 0.65, rotate: -20 }}
                      animate={{ opacity: 1, scale: 1, rotate: 0 }}
                      exit={{ opacity: 0, scale: 0.65, rotate: 20 }}
                      whileHover={{ scale: 1.07 }}
                      whileTap={{ scale: 0.9 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22 }}
                      onClick={handleSend}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-[#3b82f6]"
                      style={{ borderColor: "#2563eb" }}
                      aria-label="Send message"
                    >
                      <ArrowUpIcon className="size-[18px] text-white" />
                    </motion.button>
                  ) : (
                    <motion.button
                      key="orb"
                      type="button"
                      initial={{ opacity: 0, scale: 0.65 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.65 }}
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22 }}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#67C8FF] to-[#0047F4]"
                      aria-label="Focus input"
                      onClick={() => textareaRef.current?.focus()}
                    />
                  )}
                </AnimatePresence>
              </div>
            </div>
          </>
        ) : null}
      </motion.div>

      <div className="flex items-center justify-between gap-2 px-1">
        <ModelSelector
          selectedModelId={selectedModel}
          setSelectedModelId={onSelectModel}
          isUserAuthenticated={isUserAuthenticated}
          className="h-8 w-full min-w-[180px] max-w-[360px] rounded-full border border-[#dee4ee] bg-white/85 px-2.5 text-xs shadow-none backdrop-blur-sm"
        />
        {hasSearchSupport ? (
          <ButtonSearch
            isSelected={enableSearch}
            onToggle={setEnableSearch}
            isAuthenticated={isUserAuthenticated}
          />
        ) : null}
      </div>

      <AnimatePresence>
        {chatState === "idle" && !hasFiles ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-center text-[11px] text-[#cbd5e1]"
          >
            Try typing · press Enter to send · click the mic · drag a file onto the input
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
