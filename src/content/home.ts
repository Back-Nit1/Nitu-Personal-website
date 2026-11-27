/**
 * The recruiter's fast path: what the scrolling home page says above and
 * around the network. Rows point at atlas nodes by ID, so the long form of
 * every item still lives once, in the atlas.
 * Source: the one page résumé (Nov 2026). Keep numbers in step with it.
 */

export const hero = {
  name: 'Nityanth Maramreddy',
  role: 'AI engineer studying computer science and neuroscience at Rutgers, class of 2028.',
  line: 'I build AI that has to work outside the demo: agents that act on real email and real records, multiagent reinforcement learning, and machine learning for biology.',
}

/** Facts beside the statement. */
export const facts: [string, string][] = [
  ['Studying', 'Computer science, cell biology and neuroscience at Rutgers New Brunswick'],
  ['Based in', 'New Jersey and New York City'],
  ['Before engineering', 'Premed, with night shifts at Penn Medicine'],
]

/** Headline numbers. Each one opens the place it comes from. */
export const proof: { value: string; label: string; id: string }[] = [
  { value: '140', label: 'paying clinics on the React Native client I built at Neuropath', id: 'neuropath' },
  { value: '50', label: 'new insurance brokers reached in two weeks by the outbound system I shipped at Binder', id: 'binder' },
  { value: '6', label: 'molecular biology labs using Seqra, the peptide design pipeline I led', id: 'seqra' },
  { value: 'Top 4', label: 'finalist and Most Viral at the YC × HUD RL Environments Hackathon with Nomos', id: 'nomos' },
]

/** Read word by word as it scrolls into view. Its heading comes first. */
export const statementTitle = 'From premed to shipping software'
export const statement =
  'I started premed and worked night shifts at Penn Medicine. I moved into engineering to build the tools I wished the people around me had. Now I ship software that has to be right: clinical apps, lab tooling, and agents that can show what they did.'

export interface Role {
  org: string
  role: string
  when: string
  where: string
  line: string
  /** Atlas node with the long form. */
  id?: string
  now?: boolean
}

export const roles: Role[] = [
  {
    org: 'Binder',
    role: 'Software engineer intern',
    when: 'Sep 2026 to now',
    where: 'New York',
    line: 'Building the email layer of an AI employee for insurance brokers: it reads inbound mail, classifies intent, and drafts grounded replies that a person approves.',
    id: 'binder',
    now: true,
  },
  {
    org: 'Rutgers Cyber Physical Systems Lab',
    role: 'Undergraduate researcher',
    when: 'Aug 2026 to now',
    where: 'New Brunswick',
    line: 'Fine tuning predictive models on physiological recordings from 200 participants to find biomarkers of insulin resistance.',
    id: 'cpslab',
    now: true,
  },
  {
    org: 'Star · YC S22',
    role: 'Product intern',
    when: 'Feb to Jun 2026',
    where: 'San Francisco',
    line: 'Prototyped an AI game design agent for a no code platform serving 3,000+ teachers and creators.',
    id: 'star',
  },
  {
    org: 'Seqra',
    role: 'Cofounder & lead ML engineer',
    when: 'Mar to May 2026',
    where: 'New Brunswick',
    line: 'Fine tuned ESM 2 to generate antimicrobial peptides and ranked 800+ candidates for wet lab screening.',
    id: 'seqra',
  },
  {
    org: 'PALURA',
    role: 'Founder & lead software engineer',
    when: 'Nov 2025 to Jun 2026',
    where: 'New Brunswick',
    line: 'Led a team of four to ship two speech driven literacy games, tuned in playtests across 20+ schools.',
    id: 'palura',
  },
  {
    org: 'Neuropath Biosciences',
    role: 'Full stack software engineer',
    when: 'Jun 2025 to Jan 2026',
    where: 'London · remote',
    line: 'Built the React Native client for an AI clinical diagnostic device used by 140 paying clinics in the UK and US.',
    id: 'neuropath',
  },
  {
    org: 'Centren Health',
    role: 'Research intern',
    when: 'Sep 2025 to Jan 2026',
    where: 'Remote',
    line: 'Structured extraction from clinical reports: 91% field level accuracy on 25 hand reviewed reports.',
    id: 'centren',
  },
]

/** Shown as large cards, in this order. Everything else is listed below them. */
export const featured = ['nomos', 'naigos', 'seqra', 'crucible', 'blackstart', 'palura', 'metis', 'sentinel']
