import React, { useState } from 'react';

const DESIGN_OPTIONS = [
  {
    id: 'default',
    title: 'Desain Default',
    subtitle: 'Tampilan standar HRMv2 dengan kontras tinggi dan tata letak klasik.',
    previewBg: 'linear-gradient(135deg, #161C2D 0%, #0B0F19 100%)',
    previewAccent: '#4F46E5',
  },
  {
    id: 'liquid-glass',
    title: 'Apple Liquid Glass',
    subtitle: 'Terinspirasi macOS Tahoe dengan lapisan kaca transparan, bias ambient & specular rim.',
    previewBg: 'radial-gradient(circle at 20% 20%, rgba(56,189,248,0.45), transparent 55%), linear-gradient(135deg, rgba(24,32,54,0.88), rgba(13,19,34,0.92))',
    previewAccent: '#0A84FF',
  },
];

export default function DesignThemeSelector({
  uiDesign = 'default',
  onChangeUiDesign,
  saving = false,
  compact = false,
}) {
  const [feedback, setFeedback] = useState(null);

  const handleSelect = async (nextId) => {
    if (!onChangeUiDesign || saving || nextId === uiDesign) return;
    setFeedback(null);
    const ok = await onChangeUiDesign(nextId);
    if (ok) {
      setFeedback({ type: 'success', text: 'Tema desain disimpan ke akun Anda.' });
    } else {
      setFeedback({ type: 'error', text: 'Gagal menyimpan tema desain ke server.' });
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? '1fr' : 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '12px',
        }}
      >
        {DESIGN_OPTIONS.map((opt) => {
          const isActive = uiDesign === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={saving}
              onClick={() => handleSelect(opt.id)}
              style={{
                textAlign: 'left',
                padding: compact ? '12px 14px' : '16px',
                borderRadius: '16px',
                border: isActive
                  ? `2px solid ${opt.previewAccent}`
                  : '1px solid var(--border-color)',
                background: isActive ? 'var(--bg-hover)' : 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                cursor: saving ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                transition: 'border-color 150ms ease-out, background-color 150ms ease-out',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: compact ? '38px' : '46px',
                  height: compact ? '38px' : '46px',
                  borderRadius: '12px',
                  flexShrink: 0,
                  background: opt.previewBg,
                  border: '1px solid rgba(255,255,255,0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: isActive ? `0 0 0 3px ${opt.previewAccent}33` : 'none',
                }}
              >
                <span
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '9999px',
                    background: opt.previewAccent,
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
                  }}
                />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '13.5px', fontWeight: 700 }}>{opt.title}</strong>
                  {isActive && (
                    <span
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        background: opt.previewAccent,
                        color: '#ffffff',
                      }}
                    >
                      Aktif
                    </span>
                  )}
                </span>
                <span
                  style={{
                    display: 'block',
                    marginTop: '3px',
                    fontSize: '12px',
                    lineHeight: 1.4,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {opt.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          style={{
            marginTop: '10px',
            padding: '8px 12px',
            borderRadius: '10px',
            fontSize: '12px',
            fontWeight: 500,
            background: feedback.type === 'success' ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
            color: feedback.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)',
            border: `1px solid ${feedback.type === 'success' ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`,
          }}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
