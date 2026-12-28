import { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { QrCode, Download, Copy, Check, Lock, Globe, Users } from 'lucide-react';
import { Vault } from '@/types/database';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { LoadingSpinner } from '@/components/ui/loading';
import { showToast } from '@/lib/toast';

const CUSTOM_QR_ENDPOINT = 'https://refhub-qr.netlify.app/api/generate-qr';
const CUSTOM_QR_FREEDOM = 0;
const QR_DOWNLOAD_BACKGROUND = '#0d0d0f';
const QR_DOWNLOAD_SIZE = 2048;
// The standard code needs a stable light background and a clear quiet zone in either theme.
const QR_INK = '#402461';

interface QRCodeDialogProps {
  vault: Vault;
  onVaultUpdate?: () => void;
}

export function QRCodeDialog({ vault, onVaultUpdate }: QRCodeDialogProps) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [showUpgradeDialog, setShowUpgradeDialog] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [customQrSvg, setCustomQrSvg] = useState<string | null>(null);
  const [customQrLoading, setCustomQrLoading] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);
  const qrTriggerRef = useRef<HTMLButtonElement>(null);
  const shareActionGroupRef = useRef<HTMLDivElement>(null);
  const upgradeActionGroupRef = useRef<HTMLDivElement>(null);

  const isPrivate = vault.visibility === 'private';
  const canShare = vault.visibility !== 'private';
  const isArchived = !!vault.archived_at;
  // A private archived vault can never be upgraded to protected/public (visibility
  // is frozen), so the "upgrade to share" prompt would be a dead end that fails
  // against the DB's immutability trigger -- disable the trigger entirely instead.
  const isStuckPrivate = isPrivate && isArchived;

  // Only use public slug URL for public vaults, always use /vault/{id} for protected
  const shareUrl = vault.visibility === 'public' && vault.public_slug
    ? `${window.location.origin}/public/${vault.public_slug}`
    : `${window.location.origin}/vault/${vault.id}`;

  useEffect(() => {
    if (!open || !canShare) {
      setCustomQrSvg(null);
      setCustomQrLoading(false);
      return;
    }

    let isCurrent = true;
    const controller = new AbortController();

    const generateCustomQr = async () => {
      setCustomQrLoading(true);
      setCustomQrSvg(null);

      try {
        const response = await fetch(CUSTOM_QR_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: shareUrl,
            freedom: CUSTOM_QR_FREEDOM,
            theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
          }),
          signal: controller.signal,
        });

        const contentType = response.headers.get('content-type') ?? '';
        if (!response.ok || !contentType.includes('image/svg+xml')) {
          throw new Error('custom QR generator returned an invalid response');
        }

        const svg = await response.text();
        if (!svg.trimStart().startsWith('<svg')) {
          throw new Error('custom QR generator returned non-SVG content');
        }

        if (isCurrent) {
          setCustomQrSvg(svg);
        }
      } catch {
        // A missing custom SVG falls back to the locally generated code.
      } finally {
        if (!controller.signal.aborted && isCurrent) {
          setCustomQrLoading(false);
        }
      }
    };

    generateCustomQr();

    return () => {
      isCurrent = false;
      controller.abort();
    };
  }, [canShare, open, shareUrl]);

  const copyShareUrl = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast({ title: 'Link copied', source: shareActionGroupRef });
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen && isStuckPrivate) {
      return;
    }
    if (newOpen && isPrivate) {
      setShowUpgradeDialog(true);
    } else {
      setOpen(newOpen);
    }
  };

  const handleUpgradeToProtected = async () => {
    setUpgrading(true);
    try {
      const { error } = await supabase
        .from('vaults')
        .update({ visibility: 'protected' })
        .eq('id', vault.id);

      if (error) throw error;

      showToast({ title: 'Vault upgraded to protected ✨', source: upgradeActionGroupRef });
      setShowUpgradeDialog(false);
      setOpen(true);
      onVaultUpdate?.();
    } catch (error) {
      showToast({
        title: 'Could not upgrade vault',
        description: (error as Error).message || 'refhub could not switch this vault to protected sharing. Refresh and try again.',
        severity: 'error',
        source: upgradeActionGroupRef,
      });
    } finally {
      setUpgrading(false);
    }
  };

  const getDownloadableSvg = (svg: string) => {
    // Themed codes include their scan background. Older generators return a transparent SVG.
    if (svg.includes('data-qr-theme=')) return svg;
    const viewBoxMatch = svg.match(/<svg[^>]*viewBox="([^"]+)"/);
    const [, , width = '1024', height = '1024'] = viewBoxMatch?.[1]?.split(/\s+/) ?? [];
    const background = `<rect width="${width}" height="${height}" fill="${QR_DOWNLOAD_BACKGROUND}"/>`;
    return svg.replace(/(<svg\b[^>]*>)/, `$1${background}`);
  };

  const downloadPngFromSvg = async (svg: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = QR_DOWNLOAD_SIZE;
    canvas.height = QR_DOWNLOAD_SIZE;

    const context = canvas.getContext('2d');
    if (!context) throw new Error('unable to prepare qr download');

    const svgForDownload = getDownloadableSvg(svg);
    const blobUrl = URL.createObjectURL(new Blob([svgForDownload], { type: 'image/svg+xml' }));

    try {
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          context.clearRect(0, 0, QR_DOWNLOAD_SIZE, QR_DOWNLOAD_SIZE);
          context.drawImage(image, 0, 0, QR_DOWNLOAD_SIZE, QR_DOWNLOAD_SIZE);
          resolve();
        };
        image.onerror = () => reject(new Error('unable to render qr download'));
        image.src = blobUrl;
      });
    } finally {
      URL.revokeObjectURL(blobUrl);
    }

    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `${vault.name || 'vault'}-qr.png`;
    link.href = pngUrl;
    link.click();
  };

  const downloadQR = async () => {
    if (customQrSvg) {
      try {
        await downloadPngFromSvg(customQrSvg);
        showToast({ title: 'QR code downloaded', source: shareActionGroupRef });
      } catch (error) {
        showToast({
          title: 'Could not download QR code',
          description: (error as Error).message || 'refhub could not render this QR code for download. Try the standard QR or refresh the page.',
          severity: 'error',
          source: shareActionGroupRef,
        });
      }
      return;
    }

    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas) return;

    const link = document.createElement('a');
    link.download = `${vault.name || 'vault'}-qr.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast({ title: 'QR code downloaded', source: shareActionGroupRef });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button
            ref={qrTriggerRef}
            variant="outline"
            size="icon"
            disabled={isStuckPrivate}
            className="size-10 sm:h-8 shrink-0"
            title={isStuckPrivate ? "archived vaults can't change visibility to enable sharing" : isPrivate ? "upgrade vault to share" : "share via qr code"}
          >
            {isPrivate ? (
              <Lock className="w-4 h-4" />
            ) : (
              <QrCode className="w-4 h-4" />
            )}
          </Button>
        </DialogTrigger>
        {canShare && (
          <DialogContent className="vault-qr-dialog w-[calc(100vw-2rem)] max-w-sm sm:max-w-[30rem] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-2xl border-2 bg-card p-4 sm:p-5 [&>button]:grid [&>button]:size-9 [&>button]:place-items-center">
            <DialogHeader className="shrink-0 pr-9">
              <DialogTitle className="font-mono leading-6">
                // <span className="text-primary">share_vault</span>
              </DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">{vault.name}</DialogDescription>
            </DialogHeader>

            <div
              ref={qrRef}
              className="vault-qr-image flex aspect-square w-full sm:max-w-[400px] shrink-0 self-center items-center justify-center overflow-hidden rounded-xl bg-background"
            >
              {customQrLoading ? (
                <span role="status" className="font-mono text-sm text-muted-foreground">generating_qr...</span>
              ) : customQrSvg ? (
                // An image, not inline markup: nothing inside the generator's SVG can run in refhub's page.
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(customQrSvg)}`}
                  alt={`QR code for ${vault.name}`}
                  className="block h-auto w-full"
                />
              ) : (
                <QRCodeCanvas
                  aria-label={`QR code for ${vault.name}`}
                  value={shareUrl}
                  size={448}
                  className="!h-auto !w-full"
                  level="H"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor={QR_INK}
                />
              )}
            </div>

            <div className="flex shrink-0 items-center justify-center gap-2 text-xs text-muted-foreground">
              {vault.visibility === 'public' ? (
                <>
                  <span className="flex items-center gap-1 font-mono text-neon-green">
                    <Globe className="size-3.5" /> public
                  </span>
                  <span>scan to open</span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1 font-mono text-primary">
                    <Users className="size-3.5" /> protected
                  </span>
                  <span>access required</span>
                </>
              )}
            </div>

            <div ref={shareActionGroupRef} className="grid shrink-0 grid-cols-2 gap-2">
              <Button variant="outline" onClick={copyShareUrl} className="px-2 font-mono text-xs sm:text-sm">
                {copied ? <Check /> : <Copy />}
                {copied ? 'copied' : 'copy_link'}
              </Button>
              <Button variant="glow" onClick={downloadQR} disabled={customQrLoading} className="px-2 font-mono text-xs sm:text-sm">
                <Download /> save_qr
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* Upgrade Dialog */}
      <AlertDialog open={showUpgradeDialog} onOpenChange={setShowUpgradeDialog}>
        <AlertDialogContent className="max-w-sm rounded-2xl sm:rounded-2xl border-2 bg-card">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="font-mono">
              // <span className="text-primary">private_vault</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              switch to protected to share a qr code. anyone with the link can see the vault name
              and description. they can request access to the papers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div ref={upgradeActionGroupRef} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-0 sm:space-x-2 dialog-mobile-safe-footer shrink-0">
            <AlertDialogCancel disabled={upgrading} className="font-mono">
              cancel
            </AlertDialogCancel>
            <div className="flex w-full flex-col gap-2 sm:w-auto">
              <AlertDialogAction
                onClick={handleUpgradeToProtected}
                disabled={upgrading}
                className={cn(buttonVariants({ variant: 'glow' }), "font-mono gap-2")}
              >
                {upgrading && (
                  <LoadingSpinner size="xs" variant="inverted" />
                )}
                make_protected
              </AlertDialogAction>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
