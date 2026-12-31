// The drawing on a project's card: the kind of work most of its organisations
// want (shared/project-view.ts → sceneFor). A picture of the work, not of a place.
import type { ReactNode } from 'react';
import type { Scene } from '@shared/project-view';

const SKIN = '#8C5A3C';
const Tree = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-5 0L-3-62L3-62L5 0Z" fill="#8A6748" />
    <path d="M0-168C36-168 52-140 46-116C62-96 44-60 0-60C-44-60-62-96-46-116C-52-140-36-168 0-168Z" fill="#5E8F5B" />
    <path d="M0-168C36-168 52-140 46-116C62-96 44-60 8-60C30-92 26-140 0-168Z" fill="#4A7A4C" />
  </g>
);
const Person = ({ x, y, c, s = 1.4, spade }: { x: number; y: number; c: string; s?: number; spade?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-11 0L-8-34L8-34L11 0L4 0L0-24L-4 0Z" fill="#3A4640" />
    <path d="M-13-32C-13-62 13-62 13-32Z" fill={c} />
    {spade && <><path d="M10-46L30-26" stroke={SKIN} strokeWidth="6" strokeLinecap="round" /><path d="M34-60L24 2" stroke="#6b5a45" strokeWidth="4" /><path d="M18-4L30-2L24 14Z" fill="#8a9190" /></>}
    <circle cy="-66" r="10" fill={SKIN} />
  </g>
);
const Rain = ({ at }: { at: Array<[number, number]> }) => <>{at.map(([x, y]) => <path key={`${x}-${y}`} d={`M${x} ${y}l-7 22`} stroke="#2A7291" strokeWidth="4" strokeLinecap="round" />)}</>;
const Shoots = ({ xs, y }: { xs: number[]; y: number }) => <>{xs.map(x => <path key={x} d={`M${x} ${y}q-3-20 -9-30M${x} ${y}q3-20 9-30`} stroke="#4A7A4C" strokeWidth="6" fill="none" strokeLinecap="round" />)}</>;
const DROPS: Array<[number, number]> = [[60, 64], [130, 78], [196, 62], [262, 86], [330, 64], [376, 90]];

const SCENES: Record<Scene, ReactNode> = {
  rain: <>
    <rect width="400" height="230" fill="#DCE8EC" /><Rain at={DROPS} />
    <rect y="172" width="400" height="58" fill="#CFC4AE" /><rect x="250" y="172" width="150" height="14" fill="#9a958a" />
    <path d="M70 172Q150 238 236 172Z" fill="#7a5f45" /><path d="M88 182Q150 226 218 182Z" fill="#2A7291" opacity=".55" />
    <Shoots xs={[104, 130, 156, 182, 204]} y={190} /><Tree x={40} y={172} s={0.62} /><Person x={300} y={176} c="#C4572E" spade />
  </>,
  roof: <>
    <rect width="400" height="230" fill="#DCE8EC" /><Rain at={DROPS} />
    <rect y="196" width="400" height="34" fill="#CFC4AE" /><rect x="70" y="112" width="170" height="86" fill="#E3B893" />
    <path d="M52 116L155 58L258 116Z" fill="#8d4a2c" /><rect x="96" y="138" width="34" height="60" fill="#7a3a1f" /><rect x="162" y="136" width="44" height="32" fill="#fff8ea" />
    <path d="M250 116V138H292V150" stroke="#53706b" strokeWidth="8" fill="none" strokeLinejoin="round" />
    <rect x="262" y="148" width="62" height="50" rx="8" fill="#2A7291" /><path d="M262 166h62" stroke="#fff" strokeWidth="3" opacity=".6" /><Person x={356} y={198} c="#D9A32B" s={1.25} />
  </>,
  garden: <>
    <rect width="400" height="230" fill="#E3EBD6" /><rect y="186" width="400" height="44" fill="#7a5f45" />
    <Tree x={330} y={186} s={0.85} /><Tree x={64} y={186} s={0.7} /><Person x={205} y={186} c="#D9A32B" spade /><Shoots xs={[116, 146, 268, 290]} y={186} />
  </>,
  kitchen: <>
    <rect width="400" height="230" fill="#F3DCC6" /><rect x="60" y="30" width="280" height="170" fill="#DDAF8E" /><rect x="96" y="70" width="208" height="84" fill="#fff8ea" /><path d="M96 154h208v14H96z" fill="#8d4a2c" />
    <path d="M168 122h64v26q0 6-6 6h-52q-6 0-6-6z" fill="#3A4640" /><path d="M160 122h80" stroke="#3A4640" strokeWidth="7" strokeLinecap="round" /><path d="M184 108q-8-10 0-20M204 108q-8-10 0-20" stroke="#B9A48A" strokeWidth="5" fill="none" strokeLinecap="round" />
    <Person x={118} y={200} c="#C4572E" s={1.3} /><Person x={284} y={200} c="#2A7291" s={1.3} /><rect y="200" width="400" height="30" fill="#CFC4AE" />
  </>,
  trees: <>
    <rect width="400" height="230" fill="#E3EBD6" /><rect y="190" width="400" height="40" fill="#A9BE8C" /><path d="M120 230Q190 196 290 190H330Q250 204 214 230Z" fill="#E9DDC4" />
    <Tree x={56} y={194} s={0.95} /><Tree x={150} y={190} s={0.72} /><Tree x={344} y={198} s={1} /><Person x={232} y={204} c="#2A7291" s={1.2} /><Person x={270} y={202} c="#C4572E" s={0.9} />
  </>,
  slope: <>
    <rect width="400" height="230" fill="#DCE8EC" /><path d="M0 230V120Q120 118 210 156T400 206V230Z" fill="#A98A5E" /><path d="M0 120Q120 118 210 156T400 206" fill="none" stroke="#5E8F5B" strokeWidth="14" />
    <rect x="300" y="146" width="66" height="46" fill="#DDAF8E" /><path d="M290 148L333 122L376 148Z" fill="#8d4a2c" /><Tree x={50} y={121} s={0.3} /><Tree x={112} y={126} s={0.3} /><Rain at={[[190, 24], [230, 50], [270, 20], [320, 44], [360, 20], [150, 40]]} />
  </>,
  people: <>
    <rect width="400" height="230" fill="#EFE3CF" /><rect y="190" width="400" height="40" fill="#CFC4AE" /><Tree x={70} y={190} s={0.8} /><Tree x={330} y={190} s={0.8} />
    <Person x={150} y={190} c="#C4572E" /><Person x={205} y={190} c="#2A7291" /><Person x={258} y={190} c="#D9A32B" />
  </>,
};
export function ProjectScene({ scene, className }: { scene: Scene; className?: string }) {
  return <svg viewBox="0 56 400 170" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">{SCENES[scene]}</svg>;
}
