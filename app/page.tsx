'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { uploadAndTrainDocument, getDocuments, deleteDocuments, type RAGDocument } from '@/lib/ragKnowledgeBase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  FiSend,
  FiPlus,
  FiMenu,
  FiX,
  FiMessageSquare,
  FiUpload,
  FiChevronRight,
  FiClock,
  FiStar,
  FiCheck,
  FiPackage,
  FiSearch,
  FiTrash2,
  FiFile,
  FiLoader,
  FiAlertCircle,
  FiChevronDown,
  FiChevronUp,
} from 'react-icons/fi'

// ---------- Constants ----------
const AGENT_ID = '699c2a575a7ff8fc89ed8dcb'
const RAG_ID = '699c2a42e9e49857cb77e1d2'
const STORAGE_KEY = 'product_rec_conversations'

// ---------- Types ----------
interface Recommendation {
  name: string
  description: string
  reason: string
  features: string[]
}

interface ParsedAgentResponse {
  response: string
  recommendations: Recommendation[]
  follow_up_suggestions: string[]
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  recommendations: Recommendation[]
  suggestions: string[]
  timestamp: number
}

interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

// ---------- Sample Data ----------
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: 'I need a CRM for my startup with about 15 employees.',
    recommendations: [],
    suggestions: [],
    timestamp: Date.now() - 60000,
  },
  {
    id: 'sample-2',
    role: 'assistant',
    content: 'Based on your startup size and needs, here are some excellent CRM options that would work well for a team of 15:',
    recommendations: [
      {
        name: 'HubSpot CRM',
        description: 'A comprehensive, user-friendly CRM platform with free tier and scalable pricing for growing teams.',
        reason: 'Ideal for startups because it offers a generous free plan with essential CRM features, and scales affordably as your team grows beyond 15 employees.',
        features: ['Contact Management', 'Email Tracking', 'Pipeline Management', 'Free Tier Available', 'Marketing Integration'],
      },
      {
        name: 'Pipedrive',
        description: 'A sales-focused CRM designed with simplicity and visual pipeline management at its core.',
        reason: 'Perfect for small teams that need to focus on deal flow without getting bogged down in complex configurations.',
        features: ['Visual Sales Pipeline', 'Activity Reminders', 'Email Integration', 'Mobile App', 'Customizable Fields'],
      },
      {
        name: 'Freshsales',
        description: 'An AI-powered CRM with built-in phone and email, plus lead scoring capabilities.',
        reason: 'Great value for startups needing AI-driven insights and built-in communication tools without extra integrations.',
        features: ['AI Lead Scoring', 'Built-in Phone', 'Workflow Automation', 'Territory Management', 'Affordable Pricing'],
      },
    ],
    suggestions: [
      'What pricing plans are available for HubSpot CRM?',
      'Can you compare Pipedrive vs Freshsales in detail?',
      'Which CRM has the best mobile app?',
    ],
    timestamp: Date.now() - 30000,
  },
]

const EXAMPLE_PROMPTS = [
  'Find me a marketing tool',
  'Compare your enterprise plans',
  "What's best for small teams?",
  'I need a CRM for my startup',
]

// ---------- Helpers ----------
function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

function parseAgentResponse(result: any): ParsedAgentResponse {
  const fallback: ParsedAgentResponse = {
    response: '',
    recommendations: [],
    follow_up_suggestions: [],
  }

  try {
    const raw = result?.response
    let parsed: any = {}

    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw)
      } catch {
        parsed = { response: raw }
      }
    } else if (typeof raw === 'object' && raw !== null) {
      if (raw.result) {
        if (typeof raw.result === 'string') {
          try {
            parsed = JSON.parse(raw.result)
          } catch {
            parsed = { response: raw.result }
          }
        } else if (typeof raw.result === 'object') {
          parsed = raw.result
        }
      } else if (raw.message && typeof raw.message === 'string') {
        try {
          parsed = JSON.parse(raw.message)
        } catch {
          parsed = { response: raw.message }
        }
      } else {
        parsed = raw
      }
    }

    // If parsed itself has a nested response/result that's a string containing JSON
    if (typeof parsed?.response === 'string') {
      try {
        const innerParsed = JSON.parse(parsed.response)
        if (typeof innerParsed === 'object' && innerParsed !== null && (innerParsed.recommendations || innerParsed.follow_up_suggestions)) {
          parsed = innerParsed
        }
      } catch {
        // response is just text, keep as-is
      }
    }

    const responseText = typeof parsed?.response === 'string'
      ? parsed.response
      : typeof parsed?.message === 'string'
        ? parsed.message
        : typeof parsed?.text === 'string'
          ? parsed.text
          : typeof parsed?.answer === 'string'
            ? parsed.answer
            : typeof raw === 'string'
              ? raw
              : ''

    const recommendations = Array.isArray(parsed?.recommendations)
      ? parsed.recommendations.map((rec: any) => ({
          name: rec?.name ?? 'Unnamed Product',
          description: rec?.description ?? '',
          reason: rec?.reason ?? '',
          features: Array.isArray(rec?.features) ? rec.features : [],
        }))
      : []

    const follow_up_suggestions = Array.isArray(parsed?.follow_up_suggestions)
      ? parsed.follow_up_suggestions.filter((s: any) => typeof s === 'string')
      : []

    return {
      response: responseText,
      recommendations,
      follow_up_suggestions,
    }
  } catch {
    return fallback
  }
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  return d.toLocaleDateString()
}

// ---------- Markdown Renderer ----------
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ---------- Error Boundary ----------
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------- Recommendation Card ----------
function RecommendationCard({ rec, index }: { rec: Recommendation; index: number }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <Card className="bg-card border-border/40 shadow-md hover:shadow-lg transition-all duration-300">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
              <FiPackage className="w-4 h-4 text-primary" />
            </div>
            <CardTitle className="text-base font-semibold font-serif tracking-wide text-card-foreground">
              {rec.name || 'Unnamed Product'}
            </CardTitle>
          </div>
          <Badge variant="secondary" className="text-xs flex-shrink-0">
            #{index + 1}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        {rec.description && (
          <p className="text-sm text-muted-foreground leading-relaxed">{rec.description}</p>
        )}
        {rec.reason && (
          <div className="bg-secondary/50 rounded-lg p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <FiStar className="w-3.5 h-3.5 text-accent-foreground" style={{ color: 'hsl(43 75% 38%)' }} />
              <span className="text-xs font-medium tracking-wide uppercase" style={{ color: 'hsl(43 75% 38%)' }}>Why Recommended</span>
            </div>
            <p className="text-sm text-card-foreground leading-relaxed">{rec.reason}</p>
          </div>
        )}
        {Array.isArray(rec.features) && rec.features.length > 0 && (
          <div>
            <button
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors mb-2"
            >
              <span>Features ({rec.features.length})</span>
              {expanded ? <FiChevronUp className="w-3 h-3" /> : <FiChevronDown className="w-3 h-3" />}
            </button>
            {expanded && (
              <div className="flex flex-wrap gap-1.5">
                {rec.features.map((feature, fi) => (
                  <Badge key={fi} variant="outline" className="text-xs font-normal border-border/60">
                    <FiCheck className="w-3 h-3 mr-1 flex-shrink-0" />
                    {feature}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ---------- Chat Message Component ----------
function ChatMessageBubble({
  message,
  onSuggestionClick,
}: {
  message: ChatMessage
  onSuggestionClick: (text: string) => void
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end mb-4">
        <div className="max-w-[80%] md:max-w-[70%]">
          <div className="bg-primary text-primary-foreground rounded-2xl rounded-br-md px-4 py-3 shadow-sm">
            <p className="text-sm leading-relaxed">{message.content}</p>
          </div>
          <p className="text-xs text-muted-foreground mt-1 text-right">{formatTimestamp(message.timestamp)}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex justify-start mb-6">
      <div className="max-w-[90%] md:max-w-[80%]">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center">
            <FiPackage className="w-3.5 h-3.5 text-primary" />
          </div>
          <span className="text-xs font-medium text-muted-foreground">Product Advisor</span>
        </div>

        {message.content && (
          <div className="bg-card rounded-2xl rounded-tl-md px-4 py-3 shadow-sm border border-border/30 mb-3">
            {renderMarkdown(message.content)}
          </div>
        )}

        {Array.isArray(message.recommendations) && message.recommendations.length > 0 && (
          <div className="space-y-3 mb-3">
            {message.recommendations.map((rec, i) => (
              <RecommendationCard key={i} rec={rec} index={i} />
            ))}
          </div>
        )}

        {Array.isArray(message.suggestions) && message.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {message.suggestions.map((suggestion, si) => (
              <button
                key={si}
                onClick={() => onSuggestionClick(suggestion)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-full border border-border/30 transition-all duration-200 hover:shadow-sm"
              >
                <FiChevronRight className="w-3 h-3 flex-shrink-0" />
                {suggestion}
              </button>
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground mt-2">{formatTimestamp(message.timestamp)}</p>
      </div>
    </div>
  )
}

// ---------- Welcome Screen ----------
function WelcomeScreen({ onPromptClick }: { onPromptClick: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-4 py-12">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6">
        <FiPackage className="w-8 h-8 text-primary" />
      </div>
      <h2 className="text-2xl font-serif font-semibold text-foreground mb-2 tracking-wide">
        Product Recommendations
      </h2>
      <p className="text-sm text-muted-foreground mb-8 max-w-md text-center leading-relaxed">
        Describe what you are looking for and get personalized product recommendations tailored to your needs.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg w-full">
        {EXAMPLE_PROMPTS.map((prompt, i) => (
          <button
            key={i}
            onClick={() => onPromptClick(prompt)}
            className="flex items-center gap-3 px-4 py-3 bg-card hover:bg-secondary/60 border border-border/30 rounded-xl text-left transition-all duration-200 hover:shadow-md group"
          >
            <FiSearch className="w-4 h-4 text-muted-foreground group-hover:text-primary flex-shrink-0 transition-colors" />
            <span className="text-sm text-foreground">{prompt}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------- Knowledge Base Panel ----------
function KnowledgeBasePanel() {
  const [documents, setDocuments] = useState<RAGDocument[]>([])
  const [kbLoading, setKbLoading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadDocuments = useCallback(async () => {
    setKbLoading(true)
    try {
      const result = await getDocuments(RAG_ID)
      if (result.success && Array.isArray(result.documents)) {
        setDocuments(result.documents)
      }
    } catch {
      // silently handle
    }
    setKbLoading(false)
  }, [])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadStatus('Uploading and training...')
    setUploadError(null)

    try {
      const result = await uploadAndTrainDocument(RAG_ID, file)
      if (result.success) {
        setUploadStatus('Document uploaded successfully!')
        await loadDocuments()
      } else {
        setUploadError(result.error ?? 'Upload failed')
        setUploadStatus(null)
      }
    } catch {
      setUploadError('An error occurred during upload')
      setUploadStatus(null)
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setTimeout(() => setUploadStatus(null), 3000)
  }

  const handleDeleteDocument = async (fileName: string) => {
    setKbLoading(true)
    try {
      const result = await deleteDocuments(RAG_ID, [fileName])
      if (result.success) {
        await loadDocuments()
      }
    } catch {
      // silently handle
    }
    setKbLoading(false)
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground mb-1 font-serif tracking-wide">
          Product Catalog
        </h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Upload your product catalog files (PDF, DOCX, TXT) to improve recommendation quality.
        </p>
      </div>

      <div
        onClick={() => fileInputRef.current?.click()}
        className="border-2 border-dashed border-border/60 rounded-xl p-6 text-center cursor-pointer hover:border-primary/50 hover:bg-secondary/30 transition-all duration-200"
      >
        <FiUpload className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
        <p className="text-sm text-muted-foreground">Click to upload a file</p>
        <p className="text-xs text-muted-foreground mt-1">PDF, DOCX, or TXT</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt"
          onChange={handleFileUpload}
          className="hidden"
        />
      </div>

      {uploadStatus && (
        <div className="flex items-center gap-2 text-xs p-2 bg-secondary/50 rounded-lg">
          <FiCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" />
          <span className="text-foreground">{uploadStatus}</span>
        </div>
      )}

      {uploadError && (
        <div className="flex items-center gap-2 text-xs p-2 bg-destructive/10 rounded-lg">
          <FiAlertCircle className="w-3.5 h-3.5 text-destructive flex-shrink-0" />
          <span className="text-destructive">{uploadError}</span>
        </div>
      )}

      <Separator className="bg-border/30" />

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Uploaded Files</span>
          <button onClick={loadDocuments} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            Refresh
          </button>
        </div>
        {kbLoading ? (
          <div className="flex items-center justify-center py-4">
            <FiLoader className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        ) : documents.length > 0 ? (
          <div className="space-y-2">
            {documents.map((doc, di) => (
              <div key={di} className="flex items-center justify-between p-2 bg-secondary/30 rounded-lg group">
                <div className="flex items-center gap-2 min-w-0">
                  <FiFile className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                  <span className="text-xs text-foreground truncate">{doc.fileName}</span>
                </div>
                <button
                  onClick={() => handleDeleteDocument(doc.fileName)}
                  className="text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100 flex-shrink-0 ml-2"
                >
                  <FiTrash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground text-center py-4">No files uploaded yet</p>
        )}
      </div>
    </div>
  )
}

// ---------- Agent Status ----------
function AgentStatusBar({ activeAgentId }: { activeAgentId: string | null }) {
  const isActive = activeAgentId === AGENT_ID

  return (
    <div className="bg-card border border-border/30 rounded-xl p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40'}`} />
          <span className="text-xs font-medium text-foreground">Product Recommendation Agent</span>
        </div>
        <Badge variant={isActive ? 'default' : 'secondary'} className="text-xs">
          {isActive ? 'Processing' : 'Ready'}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        Analyzes your needs and provides tailored product recommendations from the knowledge base.
      </p>
    </div>
  )
}

// ---------- Main Page ----------
export default function Page() {
  // Chat state
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [sidebarTab, setSidebarTab] = useState<string>('history')

  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Load conversations from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setConversations(parsed)
        }
      }
    } catch {
      // silently handle
    }
  }, [])

  // Save conversations to localStorage
  useEffect(() => {
    if (conversations.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations))
      } catch {
        // silently handle
      }
    }
  }, [conversations])

  // Auto-scroll to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversations, activeConversationId, sampleDataOn])

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null
  const displayMessages = sampleDataOn ? SAMPLE_MESSAGES : activeConversation?.messages ?? []

  const startNewConversation = useCallback(() => {
    const newConv: Conversation = {
      id: generateId(),
      title: 'New Conversation',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    setConversations((prev) => [newConv, ...prev])
    setActiveConversationId(newConv.id)
    setError(null)
    setSidebarOpen(false)
  }, [])

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return

      let currentConvId = activeConversationId

      // Create conversation if none active
      if (!currentConvId || sampleDataOn) {
        const newConv: Conversation = {
          id: generateId(),
          title: text.trim().slice(0, 50),
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        setConversations((prev) => [newConv, ...prev])
        currentConvId = newConv.id
        setActiveConversationId(newConv.id)
        setSampleDataOn(false)
      }

      const userMessage: ChatMessage = {
        id: generateId(),
        role: 'user',
        content: text.trim(),
        recommendations: [],
        suggestions: [],
        timestamp: Date.now(),
      }

      // Add user message
      setConversations((prev) =>
        prev.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                messages: [...c.messages, userMessage],
                title: c.messages.length === 0 ? text.trim().slice(0, 50) : c.title,
                updatedAt: Date.now(),
              }
            : c
        )
      )

      setInputValue('')
      setLoading(true)
      setError(null)
      setActiveAgentId(AGENT_ID)

      try {
        const result = await callAIAgent(text.trim(), AGENT_ID)

        if (result.success) {
          const parsed = parseAgentResponse(result)

          const assistantMessage: ChatMessage = {
            id: generateId(),
            role: 'assistant',
            content: parsed.response,
            recommendations: parsed.recommendations,
            suggestions: parsed.follow_up_suggestions,
            timestamp: Date.now(),
          }

          setConversations((prev) =>
            prev.map((c) =>
              c.id === currentConvId
                ? { ...c, messages: [...c.messages, assistantMessage], updatedAt: Date.now() }
                : c
            )
          )
        } else {
          setError(result.error ?? 'Failed to get a response. Please try again.')
        }
      } catch {
        setError('An unexpected error occurred. Please try again.')
      }

      setLoading(false)
      setActiveAgentId(null)
    },
    [activeConversationId, loading, sampleDataOn]
  )

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      sendMessage(inputValue)
    },
    [inputValue, sendMessage]
  )

  const handleSuggestionClick = useCallback(
    (text: string) => {
      sendMessage(text)
    },
    [sendMessage]
  )

  const handlePromptClick = useCallback(
    (text: string) => {
      sendMessage(text)
    },
    [sendMessage]
  )

  const deleteConversation = useCallback(
    (convId: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== convId))
      if (activeConversationId === convId) {
        setActiveConversationId(null)
      }
    },
    [activeConversationId]
  )

  const switchConversation = useCallback((convId: string) => {
    setActiveConversationId(convId)
    setSampleDataOn(false)
    setSidebarOpen(false)
    setError(null)
  }, [])

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex flex-col">
        {/* ---- Header ---- */}
        <header className="h-14 border-b border-border/30 bg-card/80 backdrop-blur-sm flex items-center justify-between px-4 flex-shrink-0 z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-lg hover:bg-secondary/60 transition-colors"
              aria-label="Toggle sidebar"
            >
              {sidebarOpen ? <FiX className="w-5 h-5" /> : <FiMenu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2">
              <FiPackage className="w-5 h-5 text-primary" />
              <h1 className="text-base font-serif font-semibold tracking-wide">Product Recommendations</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">
                Sample Data
              </Label>
              <Switch
                id="sample-toggle"
                checked={sampleDataOn}
                onCheckedChange={setSampleDataOn}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={startNewConversation}
              className="text-xs gap-1.5"
            >
              <FiPlus className="w-3.5 h-3.5" />
              New Chat
            </Button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden relative">
          {/* ---- Sidebar ---- */}
          {sidebarOpen && (
            <div className="absolute inset-0 z-10 md:relative md:w-80 md:flex-shrink-0">
              {/* Overlay on mobile */}
              <div
                className="absolute inset-0 bg-black/20 md:hidden"
                onClick={() => setSidebarOpen(false)}
              />
              <aside className="relative w-80 h-full bg-card border-r border-border/30 flex flex-col z-20 shadow-xl md:shadow-none">
                <Tabs value={sidebarTab} onValueChange={setSidebarTab} className="flex flex-col h-full">
                  <TabsList className="mx-3 mt-3 grid grid-cols-2">
                    <TabsTrigger value="history" className="text-xs">
                      <FiMessageSquare className="w-3.5 h-3.5 mr-1.5" />
                      History
                    </TabsTrigger>
                    <TabsTrigger value="catalog" className="text-xs">
                      <FiUpload className="w-3.5 h-3.5 mr-1.5" />
                      Catalog
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="history" className="flex-1 overflow-hidden mt-0 px-3 pb-3">
                    <ScrollArea className="h-full">
                      <div className="space-y-1 py-2">
                        {conversations.length > 0 ? (
                          conversations.map((conv) => (
                            <div
                              key={conv.id}
                              className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${conv.id === activeConversationId ? 'bg-primary/10 border border-primary/20' : 'hover:bg-secondary/50'}`}
                              onClick={() => switchConversation(conv.id)}
                            >
                              <FiMessageSquare className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm truncate text-foreground">{conv.title}</p>
                                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                  <FiClock className="w-3 h-3 flex-shrink-0" />
                                  {formatTimestamp(conv.updatedAt)}
                                </p>
                              </div>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  deleteConversation(conv.id)
                                }}
                                className="text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100 flex-shrink-0"
                              >
                                <FiTrash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        ) : (
                          <div className="text-center py-8">
                            <FiMessageSquare className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                            <p className="text-xs text-muted-foreground">No conversations yet</p>
                          </div>
                        )}
                      </div>
                    </ScrollArea>
                  </TabsContent>

                  <TabsContent value="catalog" className="flex-1 overflow-hidden mt-0 px-3 pb-3">
                    <ScrollArea className="h-full">
                      <div className="py-2">
                        <KnowledgeBasePanel />
                      </div>
                    </ScrollArea>
                  </TabsContent>
                </Tabs>
              </aside>
            </div>
          )}

          {/* ---- Main Chat Area ---- */}
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* Messages */}
            <ScrollArea className="flex-1">
              <div className="max-w-3xl mx-auto px-4 py-4">
                {displayMessages.length === 0 && !sampleDataOn ? (
                  <WelcomeScreen onPromptClick={handlePromptClick} />
                ) : (
                  <div>
                    {displayMessages.map((msg) => (
                      <ChatMessageBubble
                        key={msg.id}
                        message={msg}
                        onSuggestionClick={handleSuggestionClick}
                      />
                    ))}

                    {/* Loading indicator */}
                    {loading && (
                      <div className="flex justify-start mb-4">
                        <div className="flex items-center gap-2 bg-card rounded-2xl rounded-tl-md px-4 py-3 shadow-sm border border-border/30">
                          <div className="flex gap-1">
                            <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                            <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                            <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '300ms' }} />
                          </div>
                          <span className="text-xs text-muted-foreground ml-1">Finding recommendations...</span>
                        </div>
                      </div>
                    )}

                    {/* Error display */}
                    {error && (
                      <div className="flex justify-start mb-4">
                        <div className="flex items-center gap-2 bg-destructive/10 rounded-2xl px-4 py-3 border border-destructive/20 max-w-[80%]">
                          <FiAlertCircle className="w-4 h-4 text-destructive flex-shrink-0" />
                          <p className="text-sm text-destructive">{error}</p>
                        </div>
                      </div>
                    )}

                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>
            </ScrollArea>

            {/* ---- Input Bar ---- */}
            <div className="border-t border-border/30 bg-card/50 backdrop-blur-sm p-3 flex-shrink-0">
              <div className="max-w-3xl mx-auto">
                <form onSubmit={handleSubmit} className="flex items-center gap-2">
                  <Input
                    ref={inputRef}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="Describe what you are looking for..."
                    disabled={loading}
                    className="flex-1 bg-background/80 border-border/40 rounded-xl h-11 text-sm focus-visible:ring-primary/30"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={loading || !inputValue.trim()}
                    className="h-11 w-11 rounded-xl flex-shrink-0 p-0"
                  >
                    {loading ? (
                      <FiLoader className="w-4 h-4 animate-spin" />
                    ) : (
                      <FiSend className="w-4 h-4" />
                    )}
                  </Button>
                </form>
              </div>
            </div>

            {/* ---- Agent Status Footer ---- */}
            <div className="border-t border-border/20 bg-background p-3 flex-shrink-0">
              <div className="max-w-3xl mx-auto">
                <AgentStatusBar activeAgentId={activeAgentId} />
              </div>
            </div>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  )
}
