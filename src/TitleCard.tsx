import type { CSSProperties } from 'react'
import { device } from './model'
import type { Card } from './model'
import './title-card.css'

// These are decorative labels for titles without a shareable image.
const palettes = [
  ['#15274e', '#326fba', '#ffcc94', '#172e5d'],
  ['#40285b', '#ab5185', '#ffbe8b', '#351c51'],
  ['#10383b', '#278c87', '#d8e69b', '#0a3741'],
  ['#191c4e', '#6052cf', '#faa3b9', '#231c62'],
  ['#552242', '#cb5956', '#ffda90', '#501c39'],
  ['#102452', '#395496', '#68dfdf', '#102043'],
  ['#25344e', '#6183a0', '#ffdbb0', '#25334b'],
  ['#202448', '#594489', '#aca1ff', '#1f1744'],
]

export function TitleCard({ game }: { game: Card }) {
  const seed = [...game.id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7)
  const [top, sky, light, ink] = palettes[seed % palettes.length]
  const scene = (seed >>> 4) % 4
  const x = 170 + (seed % 39)
  return (
    <div
      className="title-card"
      style={{ '--sky': sky, '--light': light, '--ink': ink, '--top': top } as CSSProperties}
    >
      <svg viewBox="0 0 240 142" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g fill="var(--light)">
          <circle cx={x} cy={73} r="25" opacity=".14" />
          <circle cx={x} cy={73} r="18" />
          <path
            d="M126 61h5v1h-5zm2-2h1v5h-1zm87-24h2v2h-2zm-16-12h1v1h-1zm-55 18h2v2h-2zm-64 43h2v2h-2zm137-13h4v1h-4zm2-2h1v5h-1z"
            opacity=".82"
          />
        </g>
        {scene === 0 && (
          <g fill="currentColor">
            <path opacity=".55" d="M0 108 48 70 94 108 132 82 170 108 211 71 240 97V142H0Z" />
            <path d="M0 86 42 93 95 122 138 113 186 122 217 101 240 94V142H0Z" />
            <path d="M12 102 23 75 34 102zm30 11 9-19 9 19zm159 6 10-26 10 26zm12-7 16-39 16 39z" />
          </g>
        )}
        {scene === 1 && (
          <g fill="currentColor">
            <path
              opacity=".7"
              d="M0 93h18v-8h12v22h16V77h13v20h20V84h16v21h10V67h22v26h14V83h9v10h30V82h12v26h21V78h9v13h18v51H0Z"
            />
            <path d="M0 90h11v13h16v-5h14v17h24V97h6V83h7V65h2v18h9v16h9v13h16v-8h20v14h16V92h19v22h22v-10h12V73h13v35h24v34H0Z" />
            <path
              fill="var(--light)"
              opacity=".85"
              d="M73 91h3v2h-3zm9 0h3v2h-3zm-9 6h3v2h-3zm136-16h3v12h-3zm-54 20h3v2h-3zm0 5h3v2h-3zm6 0h3v2h-3zm-127 2h3v6h-3z"
            />
          </g>
        )}
        {scene === 2 && (
          <g fill="currentColor">
            <path opacity=".57" d="M0 123V94l40-20 50 24 26-7 42 19 48-21 34 6v35z" />
            <path d="M0 99q15-14 40 0t48 0 48 0 48 0 56 0v43H0Z" />
            <path
              fill="none"
              stroke="var(--light)"
              opacity=".6"
              strokeWidth="2"
              d="M79 117h18m5 0h10m48-9h43m-30 6h42m-54 5h28m-12 6h21m-152 3h19m-23-15h10"
            />
            <path d="M124 101V62l-22 33h20v6zm5-33v27h15z" />
          </g>
        )}
        {scene === 3 && (
          <g fill="currentColor">
            <path d="M0 97 41 82l51 17 37-15 57 17 54-26v67H0Z" opacity=".52" />
            <path d="M0 106h240v36H0z" />
            <path
              stroke="var(--light)"
              strokeWidth=".8"
              opacity=".6"
              d="M0 109h240M0 113h240M0 119h240M0 128h240M0 141h240M100 106 0 136m110-30-60 36m70-36-9 36m20-36 35 36m-26-36 88 36m-78-36 90 22"
              fill="none"
            />
          </g>
        )}
      </svg>
      <strong>{game.title}</strong>
      <span>{device(game.system)}</span>
    </div>
  )
}
