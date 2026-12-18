import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/branding/BrandMark';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { NotFoundMessage } from '@/components/layout/NotFoundMessage';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="brand-page relative flex min-h-screen flex-col overflow-hidden bg-background">
      <AnimatedGradientBackdrop />
      <header className="relative mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
        <Link to="/" className="rounded-xl">
          <Wordmark className="text-xl sm:text-2xl" />
        </Link>
        <ThemeToggle />
      </header>
      <main className="relative flex flex-1 items-center sm:pb-20">
        <NotFoundMessage subject="page">
          <Button asChild size="lg" className="rounded-full font-mono">
            <Link to="/"><ArrowLeft /> go_home</Link>
          </Button>
        </NotFoundMessage>
      </main>
    </div>
  );
}
