import React from 'react';

export type WindowSizeMode = 'minimized' | 'compact' | 'standard' | 'maximized';

interface WindowSizeControlsProps {
  mode: WindowSizeMode;
  onChangeMode: (mode: WindowSizeMode) => void;
  isNativeFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export const WindowSizeControls: React.FC<WindowSizeControlsProps> = ({
  mode,
  onChangeMode,
  isNativeFullscreen,
  onToggleFullscreen,
}) => {
  return (
    <div
      className="flex-row items-center gap-25"
      role="group"
      aria-label="Window size controls"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.72)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-full)',
        padding: '3px',
        boxShadow: 'var(--shadow-pill)',
      }}
    >
      <button
        type="button"
        title={mode === 'minimized' ? 'Restore window' : 'Minimize window'}
        aria-label={mode === 'minimized' ? 'Restore window' : 'Minimize window'}
        className={`btn btn-sm ${mode === 'minimized' ? 'btn-indigo' : 'btn-ghost'}`}
        style={{ padding: '4px 8px', minWidth: '28px', fontSize: '12px' }}
        onClick={() => onChangeMode(mode === 'minimized' ? 'standard' : 'minimized')}
      >
        —
      </button>
      <button
        type="button"
        title="Compact size"
        aria-label="Compact size"
        className={`btn btn-sm hide-on-mobile ${mode === 'compact' ? 'btn-secondary' : 'btn-ghost'}`}
        style={{ padding: '4px 8px', minWidth: '28px', fontSize: '11px' }}
        onClick={() => onChangeMode(mode === 'compact' ? 'standard' : 'compact')}
      >
        ▫
      </button>
      <button
        type="button"
        title={mode === 'maximized' ? 'Standard framed size' : 'Maximize to full width'}
        aria-label={mode === 'maximized' ? 'Standard framed size' : 'Maximize to full width'}
        className={`btn btn-sm ${mode === 'maximized' ? 'btn-secondary' : 'btn-ghost'}`}
        style={{ padding: '4px 8px', minWidth: '28px', fontSize: '12px' }}
        onClick={() => onChangeMode(mode === 'maximized' ? 'standard' : 'maximized')}
      >
        □
      </button>
      <button
        type="button"
        title={isNativeFullscreen ? 'Exit full screen' : 'Enter full screen'}
        aria-label={isNativeFullscreen ? 'Exit full screen' : 'Enter full screen'}
        className={`btn btn-sm ${isNativeFullscreen ? 'btn-indigo' : 'btn-ghost'}`}
        style={{ padding: '4px 8px', minWidth: '28px', fontSize: '12px' }}
        onClick={onToggleFullscreen}
      >
        ⛶
      </button>
    </div>
  );
};
