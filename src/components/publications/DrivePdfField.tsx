import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2 as LoadingIcon, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uploadPublicationDrivePdf, uploadVaultPublicationDrivePdf } from '@/lib/pdfUpload';
import type { GoogleDriveUploadState } from '@/hooks/useGoogleDriveStatus';
import { OpenLinkButton } from './OpenLinkButton';

type UploadStatus = 'idle' | 'uploading' | 'success' | 'error';

interface DrivePdfFieldProps {
  /** The Drive link as typed, or as an upload left it. */
  value: string;
  onChange: (value: string) => void;
  /** The paper being edited; a new paper can't upload until it's saved. */
  publicationId: string | undefined;
  /** Uploads to this vault's copy of the paper, or to the paper itself. */
  vaultId: string | null | undefined;
  uploadContext: 'publication' | 'vault';
  drive: GoogleDriveUploadState;
}

/** The paper dialog's Google Drive PDF: a link to type in, or a PDF to upload to the user's Drive. */
export function DrivePdfField({ value, onChange, publicationId, vaultId, uploadContext, drive }: DrivePdfFieldProps) {
  const [status, setStatus] = useState<UploadStatus>('idle');
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resetTimerRef.current) clearTimeout(resetTimerRef.current); }, []);

  const upload = async (file: File | null) => {
    if (!file || !publicationId || !drive.ready) return;

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    setStatus('uploading');
    setError('');

    try {
      const result = uploadContext === 'vault' && vaultId
        ? await uploadVaultPublicationDrivePdf(vaultId, publicationId, file)
        : await uploadPublicationDrivePdf(publicationId, file);
      onChange(result.driveUrl || '');
      setStatus('success');
      resetTimerRef.current = setTimeout(() => setStatus('idle'), 2500);
    } catch (err) {
      setError((err as Error).message);
      setStatus('error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1 sm:space-y-2 w-full box-border overflow-hidden">
      <Label htmlFor="drive_pdf" className="font-semibold font-mono text-sm block">drive_pdf</Label>
      <div className="flex gap-2">
        <Input
          id="drive_pdf"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://drive.google.com/file/d/..."
          className={`font-mono text-xs sm:text-sm w-full break-all h-9 sm:h-10 box-border transition-colors ${
            status === 'success' ? 'border-neon-green focus-visible:ring-neon-green' :
            status === 'error' ? 'border-destructive focus-visible:ring-destructive' : ''
          }`}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => void upload(e.target.files?.[0] ?? null)}
        />
        <OpenLinkButton value={value} label="Google Drive PDF" />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!publicationId || !drive.ready || status === 'uploading'}
          aria-describedby={!drive.ready ? 'drive_pdf_setup_hint' : undefined}
          onClick={() => {
            if (!drive.ready) return;
            setStatus('idle');
            setError('');
            fileInputRef.current?.click();
          }}
          className={`font-mono shrink-0 transition-all ${
            status === 'uploading' ? 'border-primary text-primary' :
            status === 'success' ? 'border-neon-green text-neon-green bg-neon-green/10' :
            status === 'error' ? 'border-destructive text-destructive bg-destructive/10' : ''
          }`}
        >
          {status === 'uploading' && <LoadingIcon className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
          {status === 'success' && <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />}
          {status === 'error' && <AlertCircle className="w-3.5 h-3.5 mr-1.5" />}
          {status === 'idle' && (drive.loading ? <LoadingIcon className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1.5" />)}
          {status === 'uploading' ? 'uploading…' :
           status === 'success' ? 'uploaded!' :
           status === 'error' ? 'retry' : 'upload_pdf'}
        </Button>
      </div>
      {!drive.ready && drive.setupHint && (
        <p id="drive_pdf_setup_hint" className="text-xs font-mono text-muted-foreground flex items-start gap-1.5 pt-0.5">
          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5 text-fuchsia-300" />
          {drive.setupHint}
        </p>
      )}
      {status === 'error' && error && (
        <p className="text-xs font-mono text-destructive flex items-start gap-1.5 pt-0.5">
          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
          {error}
        </p>
      )}
    </div>
  );
}
