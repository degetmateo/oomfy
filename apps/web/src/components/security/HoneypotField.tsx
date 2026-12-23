import React from 'react';

interface HoneypotFieldProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}

const VISUALLY_HIDDEN_STYLE: React.CSSProperties = {
  position: 'absolute',
  clipPath: 'inset(50%)',
  overflow: 'hidden',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  border: 0,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

export const HoneypotField: React.FC<HoneypotFieldProps> = ({
  value,
  onChange,
  id = 'hp-website-url',
}) => (
  <div aria-hidden="true" style={VISUALLY_HIDDEN_STYLE}>
    <label htmlFor={id}>Sitio web</label>
    <input
      id={id}
      name="website_url"
      type="text"
      tabIndex={-1}
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);
