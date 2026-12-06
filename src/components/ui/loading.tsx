import { useEffect, useState, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { Check, Loader2 as LoadingIcon } from 'lucide-react';

interface LoadingSpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'subtle' | 'inverted' | 'gradient';
  className?: string;
}

interface LoadingTextProps {
  text?: string;
  dots?: boolean;
  className?: string;
}

interface FullScreenLoaderProps {
  message?: string;
  className?: string;
}

export interface LoadingPhase {
  id: string;
  label: string;
  status: 'pending' | 'loading' | 'complete' | 'error';
}

interface LoaderProps {
  message?: string;
  className?: string;
}

interface PhaseLoaderProps {
  phases: LoadingPhase[];
  title?: string;
  subtitle?: string;
  className?: string;
  progress?: number; // Optional external progress override (0-100)
}

const loadingMessages = [
  'initializing_neurons...',
  'compiling_knowledge_graph...',
  'parsing_bibtex_quantum_state...',
  'loading_research_matrix...',
  'bootstrapping_citations...',
  'indexing_academic_vectors...',
  'calibrating_reference_engine...',
  'establishing_paper_connections...',
  'synchronizing_vault_data...',
  'decrypting_doi_algorithms...',
];

// Short words for the compact spinner replacement below — loadingMessages
// above is for full-sentence contexts (Loader), these need to fit
// inline next to other UI (buttons, headers) without wrapping.
const spinnerWords = ['loading', 'fetching', 'syncing', 'indexing', 'computing', 'parsing'];

// Text-based "spinner": a CSS animate-spin ring can visually freeze mid-
// rotation under heavy compositor load (e.g. many backdrop-blur layers on
// screen at once) while the page stays fully interactive — the animation
// itself just never gets composited. Cycling text is driven by React state
// on the main thread, so it can't get stuck the same way.
export function LoadingSpinner({ size = 'md', variant = 'default', className }: LoadingSpinnerProps) {
  const [wordIndex, setWordIndex] = useState(0);
  const [dotCount, setDotCount] = useState(0);

  useEffect(() => {
    const wordInterval = setInterval(() => {
      setWordIndex((i) => (i + 1) % spinnerWords.length);
    }, 1600);
    const dotInterval = setInterval(() => {
      setDotCount((d) => (d + 1) % 4);
    }, 400);
    return () => {
      clearInterval(wordInterval);
      clearInterval(dotInterval);
    };
  }, []);

  const sizeClasses = {
    xs: 'text-[10px]',
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
    xl: 'text-lg'
  };

  const variantClasses = {
    default: 'text-primary',
    subtle: 'text-muted-foreground',
    inverted: 'text-foreground',
    gradient: 'text-gradient'
  };

  return (
    <span className={cn(
      "font-mono select-none whitespace-nowrap",
      sizeClasses[size],
      variantClasses[variant],
      className
    )}>
      {spinnerWords[wordIndex]}{'.'.repeat(dotCount)}
    </span>
  );
}

// Loading text with optional animated dots
function LoadingText({ text, dots = true, className }: LoadingTextProps) {
  const [dotCount, setDotCount] = useState(0);

  useEffect(() => {
    if (!dots) return;
    
    const interval = setInterval(() => {
      setDotCount(prev => (prev + 1) % 4);
    }, 400);
    
    return () => clearInterval(interval);
  }, [dots]);

  return (
    <span className={cn("font-mono text-sm text-muted-foreground", className)}>
      {text}
      {dots && <span className="inline-block w-4">{'.'.repeat(dotCount)}</span>}
    </span>
  );
}

// Full-screen loading state for app boot and auth checks
export function FullScreenLoader({ message, className }: FullScreenLoaderProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center min-h-screen bg-background", className)}>
      <LoadingSpinner size="lg" variant="default" />
      <LoadingText text={message || "loading..."} className="mt-4" />
    </div>
  );
}

// Terminal-style loader for page sections; fills its container, not the screen
export function Loader({ message, className }: LoaderProps) {
  const [dots, setDots] = useState('');
  const [currentMessage, setCurrentMessage] = useState(message || loadingMessages[0]);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Animate dots
    const dotsInterval = setInterval(() => {
      setDots(prev => prev.length >= 3 ? '' : prev + '.');
    }, 400);

    // Rotate messages if no custom message
    let messageInterval: NodeJS.Timeout;
    if (!message) {
      messageInterval = setInterval(() => {
        setCurrentMessage(loadingMessages[Math.floor(Math.random() * loadingMessages.length)]);
      }, 2000);
    }

    // Progress to 100% in 3 seconds with random increments
    const startTime = Date.now();
    const duration = 3000; // 3 seconds
    
    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const targetProgress = Math.min((elapsed / duration) * 100, 100);
      
      setProgress(prev => {
        // Add random variation but trend towards target
        const diff = targetProgress - prev;
        const increment = Math.random() * Math.max(diff * 0.5, 2);
        const newProgress = Math.min(prev + increment, 100);
        return newProgress;
      });

      // Stop when we reach 100%
      if (elapsed >= duration) {
        setProgress(100);
      }
    }, 100);

    return () => {
      clearInterval(dotsInterval);
      clearInterval(messageInterval);
      clearInterval(progressInterval);
    };
  }, [message]);

  return (
    <div className={cn("flex flex-col items-center gap-6 p-4 sm:p-8", className)}>
      {/* Terminal-style window */}
      <div className="w-full max-w-xl bg-card border-2 border-border rounded-lg overflow-hidden shadow-xl">
        {/* Terminal header */}
        <div className="bg-muted/50 px-4 py-2 flex items-center gap-2 border-b border-border">
          <div className="flex gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500/80" />
            <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
            <div className="w-3 h-3 rounded-full bg-green-500/80" />
          </div>
          <span className="text-xs font-mono text-muted-foreground ml-2">refhub.io</span>
        </div>

        {/* Terminal content */}
        <div className="p-4 sm:p-6 font-mono text-sm space-y-4">
          {/* ASCII art logo */}
          <pre className="text-gradient text-[8px] sm:text-xs leading-tight select-none">
{`
 *******   ******** ******** **      ** **     ** ******  
/**////** /**///// /**///// /**     /**/**    /**/*////** 
/**   /** /**      /**      /**     /**/**    /**/*   /** 
/*******  /******* /******* /**********/**    /**/******  
/**///**  /**////  /**////  /**//////**/**    /**/*//// **
/**  //** /**      /**      /**     /**/**    /**/*    /**
/**   //**/********/**      /**     /**//******* /******* 
//     // //////// //       //      //  ///////  ///////  
`}
          </pre>

          {/* Loading message */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <span className="text-primary">$</span>
              <span>{currentMessage}{dots}</span>
            </div>
            
            {/* Progress bar */}
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-primary transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
            
            {/* Progress percentage */}
            <div className="text-right text-xs text-muted-foreground">
              {progress.toFixed(0)}%
            </div>
          </div>

          {/* Blinking cursor */}
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="text-primary">▸</span>
            <span className="inline-block w-2 h-4 bg-primary animate-pulse" />
          </div>
        </div>
      </div>

      {/* Fun status message */}
      <p className="text-xs text-muted-foreground font-mono text-center max-w-xs">
        // brewing_coffee_for_the_neural_network ☕
      </p>
    </div>
  );
}

// Minimal loading indicator for icon-sized slots (buttons, inline status
// rows) — bouncing dots instead of a spinning ring: a ring frozen mid-
// rotation reads as visibly broken, but a few dots read fine even paused.
export function SpinnerLoader({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-0.5", className)}>
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '150ms' }} />
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  );
}

// How long a phase loader stays up once everything has loaded: every phase green and the bar full,
// so a fast load still reads as finished instead of cutting off mid-list (#347).
export const PHASE_LOADER_FINISH_MS = 400;

// Phase-based loader with progress visualization
export function PhaseLoader({ phases, title = 'initializing_refhub', subtitle, className, progress: externalProgress }: PhaseLoaderProps) {
  const [dots, setDots] = useState('');
  const [glitchText, setGlitchText] = useState(false);

  // Calculate progress based on phases, or use external progress if provided
  const progress = useMemo(() => {
    if (externalProgress !== undefined) {
      return Math.round(externalProgress);
    }
    const completed = phases.filter(p => p.status === 'complete').length;
    const loading = phases.filter(p => p.status === 'loading').length;
    return Math.round(((completed + loading * 0.5) / phases.length) * 100);
  }, [phases, externalProgress]);

  const currentPhase = useMemo(() => {
    return phases.find(p => p.status === 'loading') || phases.find(p => p.status === 'pending');
  }, [phases]);

  const allComplete = useMemo(() => {
    return phases.every(p => p.status === 'complete');
  }, [phases]);

  // Animate dots
  useEffect(() => {
    const interval = setInterval(() => {
      setDots(prev => prev.length >= 3 ? '' : prev + '.');
    }, 400);
    return () => clearInterval(interval);
  }, []);

  // Random glitch effect
  useEffect(() => {
    const glitchInterval = setInterval(() => {
      if (Math.random() > 0.85) {
        setGlitchText(true);
        setTimeout(() => setGlitchText(false), 100);
      }
    }, 500);
    return () => clearInterval(glitchInterval);
  }, []);

  return (
    <div className={cn("min-h-screen bg-background flex items-center justify-center", className)}>
      <div className="w-full max-w-lg px-3 sm:px-6">
        {/* Terminal window */}
        <div className="bg-card border-2 border-border rounded-lg overflow-hidden shadow-2xl">
          {/* Terminal header */}
          <div className="bg-muted/50 px-4 py-2 flex items-center gap-2 border-b border-border">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 transition-colors" />
              <div className="w-3 h-3 rounded-full bg-yellow-500/80 hover:bg-yellow-500 transition-colors" />
              <div className="w-3 h-3 rounded-full bg-green-500/80 hover:bg-green-500 transition-colors" />
            </div>
            <span className="text-xs font-mono text-muted-foreground ml-2">refhub.io — loading</span>
          </div>

          {/* Terminal content */}
          <div className="p-4 sm:p-6 font-mono text-sm space-y-4 sm:space-y-6">
            {/* Title with glitch effect */}
            <div className="space-y-1">
              <h1 className={cn(
                "text-xl font-bold transition-all duration-75",
                glitchText && "text-primary translate-x-[1px] skew-x-1"
              )}>
                <span className="text-primary">$</span> {title}
                <span className="text-primary animate-pulse">{dots}</span>
              </h1>
              {subtitle && (
                <p className="text-muted-foreground text-xs pl-4">// {subtitle}</p>
              )}
            </div>

            {/* Progress bar */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>progress</span>
                <span className="text-primary tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-primary to-primary/80 rounded-full"
                  style={{ 
                    width: `${progress}%`,
                    transition: 'width 150ms ease-out'
                  }}
                />
              </div>
            </div>

            {/* Phase list */}
            <div className="space-y-2 border-l-2 border-border pl-4 ml-1">
              {phases.map((phase, index) => (
                <div 
                  key={phase.id}
                  className={cn(
                    "flex items-center gap-3 text-sm transition-all duration-300",
                    phase.status === 'complete' && "text-green-500",
                    phase.status === 'loading' && "text-primary",
                    phase.status === 'pending' && "text-muted-foreground/50",
                    phase.status === 'error' && "text-destructive"
                  )}
                  style={{ 
                    animationDelay: `${index * 100}ms`,
                    opacity: phase.status === 'pending' ? 0.4 : 1
                  }}
                >
                  <div className="w-5 h-5 flex items-center justify-center shrink-0">
                    {phase.status === 'complete' && (
                      <Check className="w-4 h-4 animate-in zoom-in duration-200" />
                    )}
                    {phase.status === 'loading' && (
                      // Static, not animate-spin: the phase label itself already
                      // carries the "in progress" cue via its own trailing dots.
                      <LoadingIcon className="w-4 h-4" />
                    )}
                    {phase.status === 'pending' && (
                      <div className="w-2 h-2 rounded-full bg-current" />
                    )}
                    {phase.status === 'error' && (
                      <span className="text-xs">✗</span>
                    )}
                  </div>
                  <span className={cn(
                    "transition-all duration-300",
                    phase.status === 'loading' && "font-semibold"
                  )}>
                    {phase.label}
                    {phase.status === 'loading' && <span className="text-primary">{dots}</span>}
                  </span>
                </div>
              ))}
            </div>

            {/* Current operation */}
            {currentPhase && !allComplete && (
              <div className="pt-2 border-t border-border">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="text-primary">▸</span>
                  <span>executing: </span>
                  <span className="text-foreground">{currentPhase.label}</span>
                  <div className="inline-block w-2 h-4 bg-primary animate-pulse ml-1" />
                </div>
              </div>
            )}

            {/* Completion message */}
            {allComplete && (
              <div className="pt-2 border-t border-border animate-in fade-in duration-500">
                <div className="flex items-center gap-2 text-xs text-green-500">
                  <span>▸</span>
                  <span>initialization_complete ✨</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fun footer message */}
        <p className="text-xs text-muted-foreground font-mono text-center mt-6 animate-pulse">
          // {allComplete ? 'ready_to_explore_your_research 🚀' : 'brewing_knowledge_graphs ☕'}
        </p>
      </div>
    </div>
  );
}
