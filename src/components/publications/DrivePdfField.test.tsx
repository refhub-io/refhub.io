import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

const { uploadPublicationDrivePdf, uploadVaultPublicationDrivePdf } = vi.hoisted(() => ({
  uploadPublicationDrivePdf: vi.fn(),
  uploadVaultPublicationDrivePdf: vi.fn(),
}));
vi.mock('@/lib/pdfUpload', () => ({ uploadPublicationDrivePdf, uploadVaultPublicationDrivePdf }));

import { DrivePdfField } from './DrivePdfField';

const READY = { ready: true, loading: false, setupHint: '' };

function Field(props: Partial<Parameters<typeof DrivePdfField>[0]>) {
  const [value, setValue] = useState('');
  return (
    <DrivePdfField
      value={value}
      onChange={setValue}
      publicationId="vp-1"
      vaultId="vault-1"
      uploadContext="vault"
      drive={READY}
      {...props}
    />
  );
}

const pdf = new File(['%PDF-1.4'], 'paper.pdf', { type: 'application/pdf' });
const choose = (file: File) => {
  fireEvent.click(screen.getByRole('button', { name: /upload_pdf/ }));
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
};

beforeEach(() => {
  uploadPublicationDrivePdf.mockReset();
  uploadVaultPublicationDrivePdf.mockReset();
});

describe('DrivePdfField', () => {
  it("uploads to the vault's copy of the paper and fills in the Drive link", async () => {
    uploadVaultPublicationDrivePdf.mockResolvedValue({ driveUrl: 'https://drive.google.com/file/d/abc' });
    render(<Field />);
    choose(pdf);
    await waitFor(() => expect(screen.getByLabelText('drive_pdf')).toHaveValue('https://drive.google.com/file/d/abc'));
    expect(uploadVaultPublicationDrivePdf).toHaveBeenCalledWith('vault-1', 'vp-1', pdf);
    expect(screen.getByRole('button', { name: /uploaded!/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Google Drive PDF/ })).toBeEnabled();
  });

  it('uploads to the paper itself outside a vault', async () => {
    uploadPublicationDrivePdf.mockResolvedValue({ driveUrl: 'https://drive.google.com/file/d/def' });
    render(<Field uploadContext="publication" vaultId={null} />);
    choose(pdf);
    await waitFor(() => expect(uploadPublicationDrivePdf).toHaveBeenCalledWith('vp-1', pdf));
  });

  it('shows why an upload failed, and offers a retry', async () => {
    uploadVaultPublicationDrivePdf.mockRejectedValue(new Error('Drive quota exceeded'));
    render(<Field />);
    choose(pdf);
    expect(await screen.findByText('Drive quota exceeded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/ })).toBeEnabled();
  });

  it("can't upload before Drive is set up, or for a paper not saved yet", () => {
    const { unmount } = render(<Field drive={{ ready: false, loading: false, setupHint: 'connect Google Drive first.' }} />);
    expect(screen.getByRole('button', { name: /upload_pdf/ })).toBeDisabled();
    expect(screen.getByText('connect Google Drive first.')).toBeInTheDocument();
    unmount();
    render(<Field publicationId={undefined} />);
    expect(screen.getByRole('button', { name: /upload_pdf/ })).toBeDisabled();
  });

  it('takes a typed link, and opens only a valid one', () => {
    render(<Field />);
    const open = screen.getByRole('button', { name: /Open Google Drive PDF/ });
    expect(open).toBeDisabled();
    fireEvent.change(screen.getByLabelText('drive_pdf'), { target: { value: 'javascript:alert(1)' } });
    expect(open).toBeDisabled();
    fireEvent.change(screen.getByLabelText('drive_pdf'), { target: { value: 'https://drive.google.com/file/d/xyz' } });
    expect(open).toBeEnabled();
  });
});
