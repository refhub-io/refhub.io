import { act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { dismissQuoterm, getQuotermsSnapshot } from 'quoterm';

import { toast } from './use-toast';
import { showSuccess, showToast } from '../lib/toast';

describe('refhub toast to Quoterm adapter', () => {
  afterEach(() => {
    dismissQuoterm();
  });

  it('routes toast calls through the quoterm package with refhub title and severity normalization', async () => {
    await act(async () => {
      toast({ title: 'paper_added ✨', duration: 0 });
    });

    expect(getQuotermsSnapshot().items).toHaveLength(1);
    expect(getQuotermsSnapshot().items[0]).toMatchObject({
      title: 'Paper added ✨',
      variant: 'success',
    });

    await act(async () => {
      toast({ title: 'Could not save', variant: 'destructive', duration: 0 });
    });

    expect(getQuotermsSnapshot().items[0]).toMatchObject({
      title: 'Could not save',
      variant: 'error',
    });
  });

  it('lets showToast without a severity infer one from the text, like a raw toast call', async () => {
    await act(async () => {
      showToast({ title: 'paper already in vault', duration: 0, source: null });
    });
    expect(getQuotermsSnapshot().items[0]).toMatchObject({ variant: 'warning' });

    await act(async () => {
      showToast({ title: 'already linked', severity: 'error', duration: 0, source: null });
    });
    expect(getQuotermsSnapshot().items.find((t) => t.title === 'already linked')).toMatchObject({ variant: 'error' });
  });

  it('passes explicit Save and Sync control refs as Quoterm package sources', async () => {
    const saveButton = document.createElement('button');
    const syncButton = document.createElement('button');
    saveButton.dataset.quotermAnchor = 'publication-save';
    syncButton.dataset.quotermAnchor = 'publication-sync';
    document.body.append(saveButton, syncButton);

    try {
      await act(async () => {
        toast({ title: 'Paper updated ✨', source: { current: saveButton }, duration: 0 });
      });

      expect(getQuotermsSnapshot().items[0]).toMatchObject({
        title: 'Paper updated ✨',
        sourceElement: saveButton,
        variant: 'success',
      });

      await act(async () => {
        toast({ title: 'Semantic Scholar sync failed', variant: 'destructive', feedbackSeverity: 'error', source: { current: syncButton }, duration: 0 });
      });

      expect(getQuotermsSnapshot().items[0]).toMatchObject({
        title: 'Semantic Scholar sync failed',
        sourceElement: syncButton,
        variant: 'error',
      });
    } finally {
      saveButton.remove();
      syncButton.remove();
    }
  });

  it('lets centralized toast helpers pass account settings source refs through to Quoterm', async () => {
    const accountAction = document.createElement('button');
    accountAction.dataset.quotermAnchor = 'account-profile';
    document.body.append(accountAction);

    try {
      await act(async () => {
        showSuccess('Profile updated', undefined, { source: { current: accountAction }, duration: 0 });
      });

      expect(getQuotermsSnapshot().items[0]).toMatchObject({
        title: 'Profile updated',
        sourceElement: accountAction,
        variant: 'success',
      });
    } finally {
      accountAction.remove();
    }
  });

  it('does not anchor to document.body when source is omitted and nothing is focused', async () => {
    (document.activeElement as HTMLElement | null)?.blur?.();

    await act(async () => {
      toast({ title: 'Background sync finished', duration: 0 });
    });

    expect(getQuotermsSnapshot().items[0]).toMatchObject({
      title: 'Background sync finished',
      sourceElement: null,
    });
  });

  it('anchors to document.activeElement when source is omitted and a control is focused', async () => {
    const clickedButton = document.createElement('button');
    document.body.append(clickedButton);
    clickedButton.focus();

    try {
      await act(async () => {
        toast({ title: 'Link removed', duration: 0 });
      });

      expect(getQuotermsSnapshot().items[0]).toMatchObject({
        title: 'Link removed',
        sourceElement: clickedButton,
      });
    } finally {
      clickedButton.remove();
    }
  });

  it('returns handles that update and dismiss package feedback', async () => {
    let handle: ReturnType<typeof toast>;

    await act(async () => {
      handle = toast({ title: 'Saving', duration: 0 });
    });

    await act(async () => {
      handle.update({ id: handle.id, title: 'Already exists', feedbackSeverity: 'warning' });
    });

    expect(getQuotermsSnapshot().items[0]).toMatchObject({
      title: 'Already exists',
      variant: 'warning',
      role: 'alert',
    });

    await act(async () => {
      handle.dismiss();
    });

    expect(getQuotermsSnapshot().items).toHaveLength(0);
  });
});
