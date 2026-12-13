import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { SettingsModal } from '@/components/SettingsModal';
import { ThemeProvider, useTheme } from '@/components/ThemeProvider';

function SettingsTrigger() {
  const { openSettings } = useTheme();
  return (
    <button
      type="button"
      data-testid="settings-open-btn"
      onClick={openSettings}
    >
      Instellingen
    </button>
  );
}

describe('Design Themes (Studio & Simpel) & SettingsModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-design');
  });

  it('defaults to light + studio and persists dark + simpel via SettingsModal', () => {
    render(
      <ThemeProvider>
        <SettingsTrigger />
        <SettingsModal />
      </ThemeProvider>
    );

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.design).toBe('studio');
    expect(screen.queryByTestId('settings-modal')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-open-btn'));
    expect(screen.getByTestId('settings-modal')).not.toBeNull();

    fireEvent.click(screen.getByTestId('theme-btn-dark'));
    fireEvent.click(screen.getByTestId('design-theme-btn-simpel'));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.design).toBe('simpel');
    expect(window.localStorage.getItem('vwo_app_theme_v1')).toBe('dark');
    expect(window.localStorage.getItem('vwo_design_theme_v1')).toBe('simpel');

    fireEvent.click(screen.getByTestId('design-theme-btn-coder'));
    expect(document.documentElement.dataset.design).toBe('coder');
    expect(window.localStorage.getItem('vwo_design_theme_v1')).toBe('coder');

    fireEvent.click(screen.getByTestId('settings-close-btn'));
    expect(screen.queryByTestId('settings-modal')).toBeNull();
  });
});
