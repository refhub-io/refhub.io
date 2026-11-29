import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ProfileLinks } from '@/components/profile/ProfileLinks';
import type { ResearcherCardData } from '@/lib/researchers';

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
      className="group hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 cursor-pointer"
      onClick={() => onOpen(researcher)}
    >
      <CardContent className="p-6">
        {/* Header */}
        <div className="flex items-start gap-4 mb-4">
          <Avatar className="w-16 h-16 border-2 border-border ring-2 ring-background group-hover:ring-primary/20 transition-all">
            {researcher.avatar_url ? (
              <img src={researcher.avatar_url} alt={researcher.display_name || researcher.username || 'User'} className="object-cover" />
            ) : (
              <AvatarFallback className="text-lg font-mono bg-gradient-to-br from-primary/20 to-primary/10">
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

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 mb-4 pt-4 border-t border-border/50">
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">
              {researcher.publication_count}
            </div>
            <div className="text-xs text-muted-foreground font-mono">papers</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">
              {researcher.vault_count}
            </div>
            <div className="text-xs text-muted-foreground font-mono">vaults</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">
              {researcher.public_vault_count}
            </div>
            <div className="text-xs text-muted-foreground font-mono">public</div>
          </div>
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
