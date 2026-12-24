import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ProgressiveRemoteImage } from '@/components/ui/ProgressiveRemoteImage';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ProfileLinks } from '@/components/profile/ProfileLinks';
import type { ResearcherCardData } from '@/lib/researchers';
import { FileText, FolderOpen, Globe } from 'lucide-react';

function getInitials(user: ResearcherCardData) {
  if (user.display_name) {
    return user.display_name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }
  if (user.username) {
    return user.username.slice(0, 2).toUpperCase();
  }
  return '?';
}

interface ResearcherCardProps {
  researcher: ResearcherCardData;
  onOpen: (researcher: ResearcherCardData) => void;
}

/** A researcher in the directory. */
export function ResearcherCard({ researcher, onOpen }: ResearcherCardProps) {
  return (
    <Card
      className="group relative overflow-hidden border-2 hover:border-rose-500/30 hover:scale-[1.01] transition-all duration-200 cursor-pointer"
      onClick={() => onOpen(researcher)}
    >
      {/* Accent strip in the researchers page's rose→pink (#235). */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500/60 to-pink-500/60 opacity-60 group-hover:opacity-100 transition-opacity" />
      <CardContent className="p-6">
        {/* Header */}
        <div className="flex items-start gap-4 mb-4">
          <Avatar className="w-16 h-16 border-2 border-border ring-2 ring-background group-hover:ring-rose-500/30 transition-all">
            {researcher.avatar_url ? (
              <ProgressiveRemoteImage
                src={researcher.avatar_url}
                alt={researcher.display_name || researcher.username || 'User'}
                className="size-full"
                fallback={<span className="flex size-full items-center justify-center bg-gradient-to-br from-rose-500/20 to-pink-500/10 font-mono text-lg">{getInitials(researcher)}</span>}
              />
            ) : (
              <AvatarFallback className="text-lg font-mono bg-gradient-to-br from-rose-500/20 to-pink-500/10">
                {getInitials(researcher)}
              </AvatarFallback>
            )}
          </Avatar>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-lg truncate mb-1">
              {researcher.display_name || researcher.username || 'Anonymous'}
            </h3>
            {researcher.username && (
              <p className="text-sm text-muted-foreground font-mono truncate">
                @{researcher.username}
              </p>
            )}
          </div>
        </div>

        {/* Bio */}
        {researcher.bio && (
          <p className="text-sm text-muted-foreground line-clamp-2 mb-4">
            {researcher.bio}
          </p>
        )}

        {/* Stats: one tile each, in the neon palette */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { value: researcher.publication_count, label: 'papers', Icon: FileText, tone: 'text-neon-purple', bg: 'bg-neon-purple/10 border-neon-purple/20' },
            { value: researcher.vault_count, label: 'vaults', Icon: FolderOpen, tone: 'text-neon-green', bg: 'bg-neon-green/10 border-neon-green/20' },
            { value: researcher.public_vault_count, label: 'public', Icon: Globe, tone: 'text-neon-blue', bg: 'bg-neon-blue/10 border-neon-blue/20' },
          ].map(({ value, label, Icon, tone, bg }) => (
            <div key={label} className={`rounded-lg border px-2 py-2.5 text-center ${bg}`}>
              <div className={`flex items-center justify-center gap-1.5 text-xl font-bold ${tone}`}>
                <Icon className="w-3.5 h-3.5" />
                {value}
              </div>
              <div className="text-xs text-muted-foreground font-mono mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* Social Links */}
        <div className="flex items-center gap-2 pt-4 border-t border-border/50">
          <ProfileLinks profile={researcher} stopPropagation />
          
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(researcher);
            }}
            className="font-mono ml-auto text-xs"
          >
            view_profile →
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
