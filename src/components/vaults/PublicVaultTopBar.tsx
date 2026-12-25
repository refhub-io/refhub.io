import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Wordmark } from '@/components/branding/BrandMark';

/** The top bar a signed-out visitor sees on a public vault, while it loads and once it has. */
export function PublicVaultTopBar() {
  return (
    <div className="lg:fixed top-0 left-0 right-0 lg:z-50 border-b-2 border-border bg-card/50 backdrop-blur-xl">
      <div className="px-4 py-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
          <Wordmark className="text-xl" />
        </Link>
        <Badge variant="neon" className="gap-1 font-mono">
          <Globe className="w-3 h-3" />
          public_vault
        </Badge>
      </div>
    </div>
  );
}
