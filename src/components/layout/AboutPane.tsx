import { version } from '../../../package.json';
import { useI18n } from '../../i18n';
import { Ornament } from '../ornaments/Ornament';
import flourish from '../ornaments/art/corner-flourish.svg?raw';
import mark from '../ornaments/art/page-mark.svg?raw';
import spine from '../ornaments/art/spine-label.svg?raw';
import './AboutPane.css';

interface Credit {
  name: string;
  pkg?: string;
  license: string;
}

const fonts: Credit[] = [
  { name: 'DM Sans', pkg: '@fontsource-variable/dm-sans', license: 'OFL-1.1' },
  { name: 'Newsreader', pkg: '@fontsource-variable/newsreader', license: 'OFL-1.1' },
  // The embedded font notices in katex/dist/fonts differ from the software license.
  { name: 'KaTeX', license: 'OFL-1.1' },
];

const software: Credit[] = [
  { name: '@dagrejs/dagre', license: 'MIT' },
  { name: '@formatjs/intl-segmenter', license: 'MIT' },
  { name: 'fflate', license: 'MIT' },
  { name: 'idb', license: 'ISC' },
  { name: 'katex', license: 'MIT' },
  { name: 'lucide-react', license: 'ISC' },
  { name: 'pdf-lib', license: 'MIT' },
  { name: 'pdfjs-dist', license: 'Apache-2.0' },
  { name: 'react', license: 'MIT' },
  { name: 'react-dom', license: 'MIT' },
];

function Credits({ title, entries }: { title: string; entries: Credit[] }) {
  return <>
    <h4>{title}</h4>
    <dl>
      {entries.map(({ name, pkg, license }) => <div key={name}>
        <dt>{name}{pkg && <span>{pkg}</span>}</dt>
        <dd>{license}</dd>
      </div>)}
    </dl>
  </>;
}

export default function AboutPane({ titleId }: { titleId: string }) {
  const { t } = useI18n();
  return <div className="settings-pane">
    <header className="settings-pane-head"><h2 id={titleId}>{t('about.title')}</h2></header>
    <div className="about-colophon">
      {['tl', 'tr', 'bl', 'br'].map((corner) => <Ornament key={corner} name="corner-flourish"
        svg={flourish} className="about-corner" data-c={corner} still />)}
      <Ornament svg={mark} name="page-mark" className="about-mark" still />
      <div className="about-wordmark">LexiPDF</div>
      <div className="about-tagline">{t('about.tagline')}</div>
      <div className="about-version">
        <Ornament svg={spine} name="spine-label" data-fixed-stroke="" still />
        <span>{t('about.version', { version })}</span>
      </div>
      <span>{t('welcome.localOnly')}</span>
    </div>
    <section className="about-credits">
      <h3>{t('about.madeWith')}</h3>
      <Credits title={t('about.fonts')} entries={fonts} />
      <Credits title={t('about.software')} entries={software} />
      <p>{t('about.licenseNote')}</p>
    </section>
  </div>;
}
