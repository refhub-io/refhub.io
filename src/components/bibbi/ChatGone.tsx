import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

/** A chat opened by link that no longer exists: deleted, expired (7 days), or not the user's. */
export function ChatGone() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <img src="/assets/bibbi/thinking.webp" width={96} height={96} alt="" className="size-24 rounded-full" />
      <p className="font-mono text-sm text-muted-foreground">// this chat is gone</p>
      <p className="max-w-sm text-sm text-muted-foreground">it was deleted, or it&apos;s more than 7 days since its last message, so it was cleared.</p>
      <Button asChild variant="outline" size="sm" className="font-mono"><Link to="/bibbi/chat">back to chats</Link></Button>
    </div>
  );
}
