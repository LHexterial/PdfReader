import { useEffect } from 'react';
import deskHero from './art/desk-hero.svg?raw';
import heroNight from './art/hero-night.svg?raw';
import { Ornament } from './Ornament';
import { markSeen } from './ornamentMemory';
import './WelcomeScene.css';
import './ornaments.css';

export default function WelcomeScene({ name, still }: { name: 'desk-hero' | 'hero-night'; still: boolean }) {
  // Only the assembling desk is a first-time moment. The night scene is always still, so showing it first must not
  // use up the desk's one assembly for a reader who opens a wide window in Light or Sepia later.
  useEffect(() => { if (name === 'desk-hero') markSeen('desk-hero'); }, [name]);
  return <Ornament svg={name === 'hero-night' ? heroNight : deskHero} name={name} still={still} />;
}
