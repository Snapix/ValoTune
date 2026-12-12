import type { HTMLAttributes } from 'react';
import './Persona.css';

export type PersonaState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'asleep';
export type PersonaVariant = 'obsidian' | 'mana' | 'opal' | 'halo' | 'glint' | 'command';

type PersonaProps = HTMLAttributes<HTMLDivElement> & {
  state?: PersonaState;
  variant?: PersonaVariant;
};

export function Persona({ state = 'idle', variant = 'halo', className = '', ...props }: PersonaProps) {
  const label = props['aria-label'] || `Assistant is ${state}`;
  return (
    <div
      {...props}
      className={`persona ${className}`.trim()}
      data-state={state}
      data-variant={variant}
      role="img"
      aria-label={label}
    >
      <span className="persona-aura" />
      <span className="persona-rings"><i /><i /><i /></span>
      <span className="persona-body">
        <span className="persona-core" />
        <span className="persona-highlight" />
      </span>
      <span className="persona-spark persona-spark-one" />
      <span className="persona-spark persona-spark-two" />
    </div>
  );
}

export default Persona;
