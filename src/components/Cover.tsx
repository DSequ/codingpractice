import { useState } from 'react'

const PALETTE = [
  ['#e8d5c4', '#7a4b2a'],
  ['#d6e4dc', '#2f5d4a'],
  ['#dcd6ec', '#4a3d7a'],
  ['#f1d9d9', '#8a3b3b'],
  ['#d9e6f1', '#2f4f73'],
  ['#efe5c8', '#6e5a1f'],
]

function hash(value: string): number {
  let h = 0
  for (const ch of value) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

interface CoverProps {
  title: string
  author?: string
  url?: string
  size?: 'sm' | 'md'
}

export function Cover({ title, author, url, size = 'md' }: CoverProps) {
  const [failed, setFailed] = useState(false)
  const className = `cover cover--${size}`

  if (url && !failed) {
    return <img className={className} src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
  }

  const [bg, fg] = PALETTE[hash(title) % PALETTE.length]
  return (
    <div className={`${className} cover--placeholder`} style={{ background: bg, color: fg }} aria-hidden>
      <span className="cover__title">{title}</span>
      {author && size === 'md' && <span className="cover__author">{author}</span>}
    </div>
  )
}
