import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import '../styles/landing.css';

interface LandingPageProps {
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}

const PILLARS: Array<[number, number, number, number]> = [
  [0, 6.5, 92, 0.85],
  [4, 4, 70, 0.6],
  [7.5, 5.5, 84, 0.75],
  [12, 3.2, 55, 0.5],
  [15, 6, 74, 0.65],
  [20, 3.5, 46, 0.45],
  [24, 5, 38, 0.35],
  [29, 3, 24, 0.22],
  [93.5, 6.5, 88, 0.85],
  [90, 4.2, 78, 0.7],
  [85.5, 5.8, 66, 0.62],
  [82, 3.2, 82, 0.58],
  [77, 6, 52, 0.5],
  [73, 3.6, 40, 0.4],
  [68.5, 4.8, 30, 0.3],
  [64, 3, 20, 0.2],
];

const PILLAR_COLORS: Array<[string, string]> = [
  ['#F2A24A', '#D9631A'],
  ['#E8782A', '#B84E16'],
  ['#FF7A1A', '#C25A1C'],
  ['#D9691F', '#8F3C12'],
];

const TAB_TITLES = [
  'FileShare · Groups',
  'FileShare · Invite code',
  'FileShare · Members',
  'FileShare · Files',
  'FileShare · Upload',
  'FileShare · AI Study Assistant',
];

const FEATURE_TABS = [
  {
    title: 'Group-Based Workspaces',
    desc: 'Create dedicated spaces for your classes, batches, projects and study circles. Keep each group’s resources organised in one place.',
  },
  {
    title: 'Permanent Invite Codes',
    desc: 'Every group gets its own unique invitation code. Share it with classmates and bring the right people into your workspace.',
  },
  {
    title: 'Member-Wise File Discovery',
    desc: 'Know who uploaded a resource? Browse a particular member’s contributions without searching through everyone’s files.',
  },
  {
    title: 'Powerful File Organisation',
    desc: 'Search your group’s files, filter by type, sort resources and switch between grid and list views.',
  },
  {
    title: 'Upload, Preview and Download',
    desc: 'Share study material with your group, preview supported formats and access original files when you need them.',
  },
  {
    title: 'AI-Powered Study Assistant',
    desc: 'Turn supported PDFs into summaries, explanations, exam questions, MCQs and quick revision material.',
  },
];

const DEMO_GROUPS = [
  {
    name: 'Mechanical – Batch B',
    role: 'Admin',
    members: 32,
    files: [
      ['PDF', 'Unit_3_Notes.pdf', 'Ishaan'],
      ['PDF', 'Practical_4.pdf', 'Meera'],
      ['ZIP', 'Lab_Experiment_5.zip', 'Rohan'],
      ['DOC', 'Assignment_2.docx', 'Ishaan'],
    ] as Array<[string, string, string]>,
  },
  {
    name: 'Thermo Lab Crew',
    role: 'Member',
    members: 12,
    files: [
      ['PDF', 'Heat_Transfer_Notes.pdf', 'Aanya'],
      ['IMG', 'Circuit_Diagram.png', 'Rohan'],
      ['DOC', 'Lab_Report_Draft.docx', 'Meera'],
    ] as Array<[string, string, string]>,
  },
  {
    name: 'Capstone Team',
    role: 'Member',
    members: 5,
    files: [
      ['PDF', 'Project_Proposal.pdf', 'Ishaan'],
      ['PDF', 'Literature_Review.pdf', 'Aanya'],
      ['PPT', 'Review_Slides.pptx', 'Rohan'],
    ] as Array<[string, string, string]>,
  },
];

const DEMO_MEMBERS: Array<{ name: string; files: Array<[string, string]> }> = [
  {
    name: 'Ishaan',
    files: [
      ['PDF', 'Unit_3_Notes.pdf'],
      ['DOC', 'Assignment_2.docx'],
    ],
  },
  {
    name: 'Meera',
    files: [
      ['PDF', 'Practical_4.pdf'],
      ['PDF', 'Previous_Year_Questions.pdf'],
      ['DOC', 'Lab_Report_Draft.docx'],
    ],
  },
  {
    name: 'Rohan',
    files: [
      ['ZIP', 'Lab_Experiment_5.zip'],
      ['IMG', 'Circuit_Diagram.png'],
    ],
  },
  {
    name: 'Aanya',
    files: [['PDF', 'Heat_Transfer_Notes.pdf']],
  },
];

const DEMO_FILES: Array<[string, string, string]> = [
  ['PDF', 'Unit_3_Notes.pdf', 'Ishaan'],
  ['PDF', 'Practical_4.pdf', 'Meera'],
  ['DOC', 'Assignment_2.docx', 'Rohan'],
  ['PDF', 'Previous_Year_Questions.pdf', 'Meera'],
  ['ZIP', 'Lab_Experiment_5.zip', 'Rohan'],
  ['IMG', 'Circuit_Diagram.png', 'Aanya'],
  ['PDF', 'Heat_Transfer_Notes.pdf', 'Aanya'],
  ['DOC', 'Lab_Report_Draft.docx', 'Ishaan'],
];

const TYPE_FILTERS = ['All', 'PDF', 'DOC', 'ZIP', 'IMG'] as const;

const ROLES: Array<{
  label: string;
  status: 'LOCKED' | 'OPEN';
  msg: string;
  perms: [boolean, boolean, boolean, boolean];
}> = [
  {
    label: 'Signed out',
    status: 'LOCKED',
    msg: 'Signed-out visitors can’t access protected group resources. Sign in to continue.',
    perms: [false, false, false, false],
  },
  {
    label: 'Not in group',
    status: 'LOCKED',
    msg: 'You’re signed in, but this group’s private resources are only for its members. Join with an invitation code.',
    perms: [false, false, false, false],
  },
  {
    label: 'Member',
    status: 'OPEN',
    msg: 'Members can access the resources within their groups: browse, upload and download.',
    perms: [true, true, true, false],
  },
  {
    label: 'Admin',
    status: 'OPEN',
    msg: 'Admins have the same access, plus additional group-management permissions.',
    perms: [true, true, true, true],
  },
];

const AI_SUMMARY_TEXT =
  'Heat moves in three ways: conduction through solids, convection through fluids and radiation through space. Which one dominates depends on the material and the temperature difference.';

const AI_CHIPS = [
  'Complete summary',
  'Concept explanations',
  'Key points & definitions',
  'Chapter-wise material',
  'Exam questions',
  'Interactive MCQs',
  'Quick revision notes',
  'Ask in AI chat',
] as const;

const MINI_AI_CHIPS = [
  { label: 'Summary', aiIndex: 0 },
  { label: 'Explanation', aiIndex: 1 },
  { label: 'Exam question', aiIndex: 4 },
  { label: 'MCQ', aiIndex: 5 },
] as const;

const NAV_SECTION_IDS = ['top', 'problem', 'features', 'how', 'security', 'ai'] as const;

function renderAiOutputBody(
  index: number,
  selectedMcq: number | null,
  onSelectMcq: (choice: number) => void
) {
  switch (index) {
    case 0:
      return <span>{AI_SUMMARY_TEXT}</span>;
    case 1:
      return (
        <span>
          Convection needs a fluid because the moving fluid itself carries the heat: warm fluid
          rises, cooler fluid sinks, and the loop repeats.
        </span>
      );
    case 2:
      return (
        <>
          <span>
            • <b>Conduction:</b> heat passing through direct contact.
          </span>
          <span>
            • <b>Convection:</b> heat carried by a moving fluid.
          </span>
          <span>
            • <b>Radiation:</b> heat transferred by electromagnetic waves.
          </span>
        </>
      );
    case 3:
      return (
        <>
          <span>Ch. 1 · Modes of heat transfer</span>
          <span>Ch. 2 · Steady-state conduction</span>
          <span>Ch. 3 · Convection basics</span>
          <span className="sub">Each chapter gets its own summary and key terms.</span>
        </>
      );
    case 4:
      return (
        <span>
          Explain the three modes of heat transfer, giving one everyday example of each. (5 marks)
        </span>
      );
    case 5: {
      const options = [
        { label: 'A · Conduction', correct: false },
        { label: 'B · Convection', correct: false },
        { label: 'C · Radiation', correct: true },
      ];
      return (
        <>
          <span>Heat from the Sun reaches Earth mainly by…</span>
          <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {options.map((opt, idx) => (
              <button
                key={opt.label}
                type="button"
                className={`chip opt${
                  selectedMcq === idx ? (opt.correct ? ' ok' : ' no') : ''
                }`}
                onClick={() => onSelectMcq(idx)}
              >
                {opt.label}
              </button>
            ))}
          </span>
        </>
      );
    }
    case 6:
      return (
        <>
          <span>• Three modes: conduction, convection, radiation</span>
          <span>• Radiation needs no medium</span>
          <span>• Convection needs a moving fluid</span>
        </>
      );
    case 7:
    default:
      return (
        <span>
          Ask anything about your document and get an answer based on what it says, like the
          conversation shown here.
        </span>
      );
  }
}

export function LandingPage({ onNavigate, isAuthenticated }: LandingPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const topBtnRef = useRef<HTMLButtonElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const aiDocRef = useRef<HTMLDivElement>(null);

  // Interactive demo & navigation states
  const [activeNavSection, setActiveNavSection] = useState<string>('top');
  const [activeTab, setActiveTab] = useState<number>(0);
  const [selectedGroup, setSelectedGroup] = useState<number>(0);
  const [selectedMember, setSelectedMember] = useState<number>(0);

  // Invite code copy state
  const [copyStatus, setCopyStatus] = useState<string>('');
  const [copiedLabel, setCopiedLabel] = useState<string>('Copy code');
  const copyTimerRef = useRef<number | undefined>(undefined);

  // Demo file organiser state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]>('All');
  const [sortByType, setSortByType] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'g' | 'l'>('g');

  // Upload demo state
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [uploadDone, setUploadDone] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [uploadMsg, setUploadMsg] = useState<string>(
    'Preview works for supported file formats. This is a demo; nothing is uploaded.'
  );
  const uploadMsgTimerRef = useRef<number | undefined>(undefined);
  const uploadRafRef = useRef<number | undefined>(undefined);
  const uploadTokenRef = useRef<number>(0);

  // Mini AI tab state
  const [miniChipIdx, setMiniChipIdx] = useState<number>(0);
  const [miniLoading, setMiniLoading] = useState<boolean>(false);
  const [miniMcqChoice, setMiniMcqChoice] = useState<number | null>(null);
  const miniTimerRef = useRef<number | undefined>(undefined);

  // Security role panel state
  const [roleIdx, setRoleIdx] = useState<number>(0);
  const [displayedRoleMsg, setDisplayedRoleMsg] = useState<string>(ROLES[0].msg);
  const [roleMsgFading, setRoleMsgFading] = useState<boolean>(false);
  const roleMsgTimerRef = useRef<number | undefined>(undefined);

  // AI study section state
  const [aiActiveChip, setAiActiveChip] = useState<number>(0);
  const [aiMode, setAiMode] = useState<'waiting' | 'typing' | 'chip'>('waiting');
  const [aiTypedText, setAiTypedText] = useState<string>('');
  const [aiDocStatus, setAiDocStatus] = useState<string>('Waiting for document…');
  const [aiDocScanning, setAiDocScanning] = useState<boolean>(false);
  const [aiDocHighlight, setAiDocHighlight] = useState<boolean>(false);
  const [aiPagesLit, setAiPagesLit] = useState<number>(0);
  const [aiOutputKey, setAiOutputKey] = useState<number>(0);
  const [aiDocMcqChoice, setAiDocMcqChoice] = useState<number | null>(null);
  const [cardMcqChoice, setCardMcqChoice] = useState<number | null>(null);
  const [visibleBubbles, setVisibleBubbles] = useState<boolean[]>([
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  const [scanAnimKey, setScanAnimKey] = useState<number>(0);

  const aiTimersRef = useRef<number[]>([]);
  const chatTimersRef = useRef<number[]>([]);
  const aiTokenRef = useRef<number>(0);

  const signInTarget = isAuthenticated ? '/app' : '/login';
  const getStartedTarget = isAuthenticated ? '/app' : '/register';

  const handleRouteLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleSectionScroll = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    e.preventDefault();
    const target = document.getElementById(sectionId);
    if (!target) return;
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: rm ? 'auto' : 'smooth' });
  };

  // Upload simulation helper
  const runUploadDemo = () => {
    if (uploadRafRef.current) cancelAnimationFrame(uploadRafRef.current);
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const token = ++uploadTokenRef.current;
    const t0 = performance.now();
    const dur = rm ? 1 : 2600;
    setPreviewOpen(false);
    setUploadDone(false);
    setUploadPct(0);

    const tick = (t: number) => {
      if (token !== uploadTokenRef.current) return;
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 2);
      setUploadPct(Math.round(eased * 100));
      if (p < 0.999) {
        uploadRafRef.current = requestAnimationFrame(tick);
      } else {
        setUploadPct(100);
        setUploadDone(true);
      }
    };
    uploadRafRef.current = requestAnimationFrame(tick);
  };

  // Mini AI tab trigger
  const triggerMiniAi = (chipIdxToKeep?: number) => {
    if (miniTimerRef.current) window.clearTimeout(miniTimerRef.current);
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rm) {
      setMiniLoading(false);
      if (typeof chipIdxToKeep === 'number') setMiniChipIdx(chipIdxToKeep);
      return;
    }
    setMiniLoading(true);
    miniTimerRef.current = window.setTimeout(() => {
      setMiniLoading(false);
      if (typeof chipIdxToKeep === 'number') setMiniChipIdx(chipIdxToKeep);
    }, 1100);
  };

  const handleSelectFeatureTab = (idx: number) => {
    setActiveTab(idx);
    if (idx === 4) {
      runUploadDemo();
    } else if (idx === 5) {
      triggerMiniAi();
    }
  };

  // Copy invite code
  const handleCopyCode = () => {
    const code = 'MECH-B7-4821';
    const finish = (ok: boolean) => {
      setCopyStatus(
        ok
          ? 'Copied to clipboard'
          : 'Copy not available here. Select the code and copy it manually.'
      );
      setCopiedLabel(ok ? 'Copied ✓' : 'Copy code');
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLabel('Copy code');
        setCopyStatus('');
      }, 2200);
    };

    const fallbackCopy = () => {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(textarea);
      textarea.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(textarea);
      finish(ok);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(
        () => finish(true),
        () => fallbackCopy()
      );
    } else {
      fallbackCopy();
    }
  };

  // Security role switch
  const handleSelectRole = (idx: number) => {
    setRoleIdx(idx);
    if (roleMsgTimerRef.current) window.clearTimeout(roleMsgTimerRef.current);
    setRoleMsgFading(true);
    roleMsgTimerRef.current = window.setTimeout(() => {
      setDisplayedRoleMsg(ROLES[idx].msg);
      setRoleMsgFading(false);
    }, 160);
  };

  // AI Doc play / replay sequence
  const clearAiTimers = () => {
    aiTimersRef.current.forEach((id) => window.clearTimeout(id));
    aiTimersRef.current = [];
  };

  const clearChatTimers = () => {
    chatTimersRef.current.forEach((id) => window.clearTimeout(id));
    chatTimersRef.current = [];
  };

  const playAiDoc = () => {
    clearAiTimers();
    const token = ++aiTokenRef.current;
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setAiActiveChip(0);
    setAiDocMcqChoice(null);
    setAiDocHighlight(false);
    setAiPagesLit(0);
    setAiTypedText('');

    if (rm) {
      setAiActiveChip(0);
      setAiMode('chip');
      setAiPagesLit(5);
      setAiDocHighlight(true);
      setAiDocScanning(false);
      setAiDocStatus('Study material ready · example');
      setAiOutputKey((k) => k + 1);
      return;
    }

    setAiMode('typing');
    setScanAnimKey((k) => k + 1);
    setAiDocScanning(true);
    setAiDocStatus('Scanning pages…');

    aiTimersRef.current.push(
      window.setTimeout(() => {
        if (token !== aiTokenRef.current) return;
        setAiDocHighlight(true);
      }, 120)
    );

    for (let i = 0; i < 5; i++) {
      aiTimersRef.current.push(
        window.setTimeout(() => {
          if (token !== aiTokenRef.current) return;
          setAiPagesLit(i + 1);
        }, 500 + i * 450)
      );
    }

    aiTimersRef.current.push(
      window.setTimeout(() => {
        if (token !== aiTokenRef.current) return;
        setAiDocStatus('Analysing key concepts…');
      }, 2800)
    );

    aiTimersRef.current.push(
      window.setTimeout(() => {
        if (token !== aiTokenRef.current) return;
        setAiDocStatus('Writing summary…');
        let charIdx = 0;
        const stepType = () => {
          if (token !== aiTokenRef.current) return;
          charIdx += 2;
          setAiTypedText(AI_SUMMARY_TEXT.slice(0, charIdx));
          if (charIdx < AI_SUMMARY_TEXT.length) {
            const tid = window.setTimeout(stepType, 24);
            aiTimersRef.current.push(tid);
          }
        };
        stepType();
      }, 3800)
    );

    aiTimersRef.current.push(
      window.setTimeout(() => {
        if (token !== aiTokenRef.current) return;
        setAiDocStatus('Study material ready · example');
        setAiDocScanning(false);
      }, 4100 + Math.ceil(AI_SUMMARY_TEXT.length / 2) * 24)
    );
  };

  const playAiChat = () => {
    clearChatTimers();
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rm) {
      setVisibleBubbles([true, false, true, true, false, true]);
      return;
    }
    setVisibleBubbles([false, false, false, false, false, false]);
    const steps: Array<[number, number, boolean]> = [
      [0, 300, true],
      [1, 1100, true],
      [1, 2700, false],
      [2, 2700, true],
      [3, 3900, true],
      [4, 4700, true],
      [4, 6200, false],
      [5, 6200, true],
    ];
    steps.forEach(([idx, delay, show]) => {
      const tid = window.setTimeout(() => {
        setVisibleBubbles((prev) => {
          const next = [...prev];
          next[idx] = show;
          return next;
        });
      }, delay);
      chatTimersRef.current.push(tid);
    });
  };

  const handleSelectAiChip = (idx: number) => {
    clearAiTimers();
    aiTokenRef.current++;
    setAiActiveChip(idx);
    setAiMode('chip');
    setAiOutputKey((k) => k + 1);
  };

  // Toggle .sn imperatively so React never overwrites reveal classes (.in/.done) on #aiDoc
  useEffect(() => {
    aiDocRef.current?.classList.toggle('sn', aiDocHighlight);
  }, [aiDocHighlight]);

  // Main DOM effects (pillars, particles, spotlight, tilt, scroll reveals, progress/timeline, nav active)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    document.documentElement.classList.add('landing-active');
    document.body.classList.add('landing-active');
    root.classList.add('js');

    const fine = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const handleVisibility = () => {
      document.documentElement.classList.toggle('landing-paused', document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Deterministic RNG matching original HTML
    let seed = 7;
    const rn = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    // Hero orange pillars (#pls)
    const plsEl = root.querySelector('#pls') as HTMLElement | null;
    if (plsEl) {
      plsEl.innerHTML = '';
      PILLARS.forEach((p, i) => {
        const r = 17 + rn() * 14;
        const g = 11 + rn() * 12;
        const col = PILLAR_COLORS[i % 4];
        const bar = document.createElement('i');
        bar.className = 'pl';
        bar.style.cssText =
          `--x:${p[0]};--w:${p[1]};--h:${p[2]}%;--o:${p[3]};` +
          `--r:${r.toFixed(1)}s;--g:${g.toFixed(1)}s;` +
          `--dr:-${(rn() * r).toFixed(1)}s;--dg:-${(rn() * g).toFixed(1)}s;` +
          `--c1:${col[0]};--c2:${col[1]};--i:${((i % 8) * 0.12).toFixed(2)}s`;
        plsEl.appendChild(bar);
      });
    }

    // Hero floating particles (#pts)
    const ptsEl = root.querySelector('#pts') as HTMLElement | null;
    if (ptsEl) {
      ptsEl.innerHTML = '';
      if (!rm) {
        const count = window.innerWidth < 700 ? 8 : 18;
        for (let k = 0; k < count; k++) {
          const pe = document.createElement('i');
          pe.className = 'pt';
          pe.style.cssText =
            `--x:${(rn() * 100).toFixed(1)}%;` +
            `--s:${(2 + rn() * 2.5).toFixed(1)}px;` +
            `--t:${(28 + rn() * 34).toFixed(0)}s;` +
            `--dl:-${(rn() * 40).toFixed(0)}s;` +
            `--dx:${((rn() - 0.5) * 120).toFixed(0)}px`;
          ptsEl.appendChild(pe);
        }
      }
    }

    // Scroll reveal observers
    const revealTimeouts: number[] = [];
    const revealEls = Array.from(root.querySelectorAll('[data-r]')) as HTMLElement[];
    let revealObserver: IntersectionObserver | null = null;
    if (!('IntersectionObserver' in window)) {
      revealEls.forEach((el) => el.classList.add('in', 'done'));
    } else {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const el = entry.target as HTMLElement;
            el.classList.add('in');
            revealObserver?.unobserve(el);
            const d = parseFloat(getComputedStyle(el).getPropertyValue('--d')) || 0;
            const tid = window.setTimeout(() => el.classList.add('done'), (d + 1.1) * 1000);
            revealTimeouts.push(tid);
          });
        },
        { threshold: 0.15, rootMargin: '0px 0px -6% 0px' }
      );
      revealEls.forEach((el) => revealObserver?.observe(el));
    }

    // Scatter card deck once-observer
    const onceObservers: IntersectionObserver[] = [];
    const observeOnce = (el: Element | null, threshold: number, fn: () => void) => {
      if (!el) return;
      if (!('IntersectionObserver' in window)) {
        fn();
        return;
      }
      const o = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            o.disconnect();
            fn();
          }
        },
        { threshold }
      );
      o.observe(el);
      onceObservers.push(o);
    };

    const scatEl = root.querySelector('#scat') as HTMLElement | null;
    observeOnce(scatEl, 0.55, () => {
      scatEl?.classList.add('go');
    });

    const aiDocEl = root.querySelector('#aiDoc');
    const aiChatEl = root.querySelector('#aiChat');
    observeOnce(aiDocEl, 0.4, () => playAiDoc());
    observeOnce(aiChatEl, 0.4, () => playAiChat());

    // Reduced-motion initial state for mini AI
    if (rm) {
      setMiniLoading(false);
    }

    // Page-wide mouse spotlight, magnetic CTA buttons, card .spl glow, scatter 3D tilt
    const scatGrid = scatEl?.querySelector('.grid') as HTMLElement | null;
    let hx = 0;
    let hy = 0;
    let cx = 0;
    let cy = 0;
    let spotRaf = 0;

    const hloop = () => {
      cx += (hx - cx) * 0.12;
      cy += (hy - cy) * 0.12;
      if (spotRef.current) {
        spotRef.current.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
      }
      spotRaf =
        Math.abs(hx - cx) + Math.abs(hy - cy) > 0.5 ? requestAnimationFrame(hloop) : 0;
    };

    const onSpotMove = (e: PointerEvent) => {
      const spotEl = spotRef.current;
      if (!spotEl) return;
      hx = e.clientX;
      hy = e.clientY;
      if (!spotEl.classList.contains('on')) {
        cx = hx;
        cy = hy;
        spotEl.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
        spotEl.classList.add('on');
        return;
      }
      if (!spotRaf) spotRaf = requestAnimationFrame(hloop);
    };
    const onSpotLeave = () => spotRef.current?.classList.remove('on');

    const magCleanups: Array<() => void> = [];
    const onRootPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.('.spl') as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--cx', `${e.clientX - r.left}px`);
      card.style.setProperty('--cy', `${e.clientY - r.top}px`);
    };

    const onScatMove = (e: PointerEvent) => {
      if (!scatEl || !scatGrid) return;
      const r = scatEl.getBoundingClientRect();
      scatGrid.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(1)}deg`);
      scatGrid.style.setProperty('--rx', `${(-((e.clientY - r.top) / r.height - 0.5) * 8).toFixed(1)}deg`);
    };
    const onScatLeave = () => {
      if (!scatGrid) return;
      scatGrid.style.setProperty('--rx', '0deg');
      scatGrid.style.setProperty('--ry', '0deg');
    };

    if (fine && !rm) {
      document.addEventListener('pointermove', onSpotMove, { passive: true });
      document.addEventListener('mouseleave', onSpotLeave);
      window.addEventListener('blur', onSpotLeave);
      root.querySelectorAll('.mag').forEach((node) => {
        const b = node as HTMLElement;
        const onMagMove = (e: PointerEvent) => {
          const r = b.getBoundingClientRect();
          b.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px,${((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1)}px)`;
        };
        const onMagLeave = () => {
          b.style.transform = '';
        };
        b.addEventListener('pointermove', onMagMove);
        b.addEventListener('pointerleave', onMagLeave);
        magCleanups.push(() => {
          b.removeEventListener('pointermove', onMagMove);
          b.removeEventListener('pointerleave', onMagLeave);
        });
      });
      root.addEventListener('pointermove', onRootPointerMove, { passive: true });
      scatEl?.addEventListener('pointermove', onScatMove);
      scatEl?.addEventListener('pointerleave', onScatLeave);
    }

    // Header progress, sticky nav border, timeline progress, back-to-top button
    const progEl = root.querySelector('#prog') as HTMLElement | null;
    const navEl = root.querySelector('.nav') as HTMLElement | null;
    const stepEls = Array.from(root.querySelectorAll('.st')) as HTMLElement[];
    let scrollRaf = 0;

    const onScrollFrame = () => {
      scrollRaf = 0;
      const y = window.scrollY;
      const m = document.documentElement.scrollHeight - window.innerHeight;
      if (progEl) {
        progEl.style.transform = `scaleX(${(m > 0 ? y / m : 0).toFixed(4)})`;
      }
      navEl?.classList.toggle('sc', y > 20);
      topBtnRef.current?.classList.toggle('on', y > window.innerHeight * 0.8);

      const mid = window.innerHeight * 0.55;
      let act = -1;
      stepEls.forEach((st, i) => {
        const r = st.getBoundingClientRect();
        const p = Math.max(0, Math.min(1, (mid - r.top) / (r.height || 1)));
        const bar = st.querySelector('.mid i') as HTMLElement | null;
        if (bar) {
          bar.style.transform = `scaleY(${rm ? 1 : p.toFixed(3)})`;
        }
        if (r.top < mid) act = i;
      });
      stepEls.forEach((st, i) => {
        st.classList.toggle('act', i === act);
        st.classList.toggle('dn', i < act);
      });
    };

    const scheduleScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(onScrollFrame);
    };

    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', onScrollFrame);
    onScrollFrame();

    // Nav pill active section observer
    let navObserver: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      navObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            setActiveNavSection(entry.target.id);
          });
        },
        { rootMargin: '-45% 0px -50% 0px' }
      );
      NAV_SECTION_IDS.forEach((id) => {
        const sectionEl = document.getElementById(id);
        if (sectionEl) navObserver?.observe(sectionEl);
      });
    }

    return () => {
      document.documentElement.classList.remove('landing-active', 'landing-paused');
      document.body.classList.remove('landing-active');
      document.removeEventListener('visibilitychange', handleVisibility);
      revealObserver?.disconnect();
      navObserver?.disconnect();
      onceObservers.forEach((o) => o.disconnect());
      revealTimeouts.forEach((tid) => window.clearTimeout(tid));
      clearAiTimers();
      clearChatTimers();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (uploadMsgTimerRef.current) window.clearTimeout(uploadMsgTimerRef.current);
      if (miniTimerRef.current) window.clearTimeout(miniTimerRef.current);
      if (roleMsgTimerRef.current) window.clearTimeout(roleMsgTimerRef.current);
      if (uploadRafRef.current) cancelAnimationFrame(uploadRafRef.current);
      if (spotRaf) cancelAnimationFrame(spotRaf);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);

      document.removeEventListener('pointermove', onSpotMove);
      document.removeEventListener('mouseleave', onSpotLeave);
      window.removeEventListener('blur', onSpotLeave);
      magCleanups.forEach((fn) => fn());
      root.removeEventListener('pointermove', onRootPointerMove);
      scatEl?.removeEventListener('pointermove', onScatMove);
      scatEl?.removeEventListener('pointerleave', onScatLeave);

      window.removeEventListener('scroll', scheduleScroll);
      window.removeEventListener('resize', onScrollFrame);
    };
  }, []);

  // Filtered & sorted demo files for Tab 3
  const filteredDemoFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = DEMO_FILES.filter(
      (f) =>
        (typeFilter === 'All' || f[0] === typeFilter) &&
        (!q || `${f[1]} ${f[2]}`.toLowerCase().includes(q))
    );
    return [...list].sort((a, b) =>
      sortByType
        ? a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
        : a[1].localeCompare(b[1])
    );
  }, [searchQuery, typeFilter, sortByType]);

  const activeGroup = DEMO_GROUPS[selectedGroup];
  const activeMember = DEMO_MEMBERS[selectedMember];
  const activeRole = ROLES[roleIdx];
  const isRoleOpen = activeRole.status === 'OPEN';
  const activeActions = [
    activeRole.perms[0] ? 'View' : null,
    activeRole.perms[1] ? 'Upload' : null,
    activeRole.perms[2] ? 'Download' : null,
    activeRole.perms[3] ? 'Manage group and members' : null,
  ].filter(Boolean) as string[];

  const permLabels = [
    'View group files',
    'Upload files',
    'Download files',
    'Manage the group and its members',
  ];

  const scatterFiles = [
    {
      ft: 'PDF',
      oldName: 'practical (copy).pdf',
      newName: 'Practical_4.pdf',
      owner: 'Ishaan',
      tx: '-120px',
      ty: '70px',
      r: '-14deg',
      d: '0s',
      bt: '3.1s',
    },
    {
      ft: 'PDF',
      oldName: 'notes_final_FINAL(2).pdf',
      newName: 'Unit_3_Notes.pdf',
      owner: 'Meera',
      tx: '40px',
      ty: '110px',
      r: '11deg',
      d: '0.08s',
      bt: '2.7s',
    },
    {
      ft: 'DOC',
      oldName: 'assignment (1) copy.docx',
      newName: 'Assignment_2.docx',
      owner: 'Rohan',
      tx: '140px',
      ty: '30px',
      r: '-9deg',
      d: '0.16s',
      bt: '3.4s',
    },
    {
      ft: 'PDF',
      oldName: 'scan0007.pdf',
      newName: 'PYQ_Papers.pdf',
      owner: 'Meera',
      tx: '-70px',
      ty: '-60px',
      r: '16deg',
      d: '0.24s',
      bt: '2.9s',
    },
    {
      ft: 'ZIP',
      oldName: 'Document-20241104.zip',
      newName: 'Lab_Experiment_5.zip',
      owner: 'Rohan',
      tx: '30px',
      ty: '-90px',
      r: '-12deg',
      d: '0.32s',
      bt: '3.2s',
    },
    {
      ft: 'IMG',
      oldName: 'IMG_4821.png',
      newName: 'Circuit_Diagram.png',
      owner: 'Ishaan',
      tx: '110px',
      ty: '-40px',
      r: '8deg',
      d: '0.4s',
      bt: '2.6s',
    },
  ];

  const pillNavItems = [
    { id: 'top', label: 'Home' },
    { id: 'features', label: 'Features' },
    { id: 'how', label: 'How It Works' },
    { id: 'security', label: 'Security' },
  ];

  const handleBackToTop = () => {
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: rm ? 'auto' : 'smooth' });
  };

  return (
    <div ref={rootRef} className="fs-landing-root">
      <header className="nav">
        <div className="c">
          <b style={{ font: "600 19px 'Space Grotesk', sans-serif" }}>FileShare</b>
          <nav className="pill" aria-label="Primary navigation">
            {pillNavItems.map((item) => {
              const isOn = activeNavSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={isOn ? 'on' : undefined}
                  aria-current={isOn ? 'true' : undefined}
                  onClick={(e) => handleSectionScroll(e, item.id)}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
          <div style={{ display: 'flex', gap: 8 }}>
            <a
              className="btn bg2 hm"
              href={signInTarget}
              style={{ height: 40 }}
              onClick={(e) => handleRouteLink(e, signInTarget)}
            >
              Sign In
            </a>
            <a
              className="btn bo"
              href={getStartedTarget}
              style={{ height: 40 }}
              onClick={(e) => handleRouteLink(e, getStartedTarget)}
            >
              Get Started
            </a>
          </div>
        </div>
        <i className="prog" id="prog" />
      </header>

      <section className="hero" id="top">
        <div className="bgl" aria-hidden="true">
          <div className="pls" id="pls" />
          <div className="pts" id="pts" />
          <div className="veil" />
          <div className="fade" />
        </div>
        <div className="fg">
          <div
            className="ha mono"
            style={{
              marginTop: 110,
              animationDelay: '2.4s',
              border: '1px solid #303030',
              borderRadius: 99,
              padding: '7px 14px',
              fontSize: 12,
              color: '#AAAAAA',
              background: 'rgba(24,24,24,.7)',
            }}
          >
            A shared workspace for every class
          </div>
          <h1 style={{ marginTop: 26 }}>
            <span className="ln a">Your class creates knowledge.</span>
            <span className="ln b">
              <span className="it">Give it a home.</span>
            </span>
          </h1>
          <p
            className="ha"
            style={{
              maxWidth: 660,
              margin: '28px 0 0',
              textAlign: 'center',
              color: '#AAAAAA',
              fontSize: 17,
              lineHeight: 1.65,
              animationDelay: '3.5s',
            }}
          >
            Notes, practicals, assignments and study resources — bring everything your group shares
            into one organised space. Discover resources from classmates, keep files within your
            groups, and turn supported documents into AI-powered study sessions.
          </p>
          <div
            className="ha"
            style={{
              display: 'flex',
              gap: 12,
              marginTop: 32,
              flexWrap: 'wrap',
              justifyContent: 'center',
              animationDelay: '3.75s',
            }}
          >
            <a
              className="btn bo mag"
              href={getStartedTarget}
              onClick={(e) => handleRouteLink(e, getStartedTarget)}
            >
              Create Your Workspace
              <span className="ar" aria-hidden="true">
                →
              </span>
            </a>
            <a
              className="btn bg2 mag"
              href="#features"
              onClick={(e) => handleSectionScroll(e, 'features')}
            >
              Explore the Platform
            </a>
          </div>
        </div>
        <a
          className="sind"
          href="#problem"
          aria-label="Scroll to the next section"
          onClick={(e) => handleSectionScroll(e, 'problem')}
        />
      </section>

      <section className="sec" id="problem">
        <div className="c two">
          <div data-r="l">
            <div className="eb">The problem</div>
            <h2 className="h2">Great resources shouldn’t disappear in chat history.</h2>
            <p className="p">
              Someone shares practical files. Someone else uploads lecture notes. Assignments get
              forwarded, renamed and buried in conversations. When you need them again, finding
              the right resource becomes a task of its own.
            </p>
            <div style={{ marginTop: 36, paddingTop: 28, borderTop: '1px solid #252525' }}>
              <h3
                style={{
                  font: "600 clamp(24px,3vw,32px)/1.15 'Space Grotesk', sans-serif",
                  letterSpacing: '-.02em',
                  margin: 0,
                  color: '#FF7A1A',
                }}
              >
                Give every resource a place to belong.
              </h3>
              <p className="p" style={{ marginTop: 12 }}>
                FileShare creates dedicated group workspaces where shared files stay organised and
                accessible to the appropriate group members.
              </p>
            </div>
          </div>
          <div className="card spl" id="scat" data-r="s" style={{ '--d': '.1s' } as React.CSSProperties}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="nm">
                <b className="m" style={{ font: "600 16px 'Space Grotesk', sans-serif", color: '#8A8A8A' }}>
                  Class chat
                </b>
                <b className="n" style={{ font: "600 16px 'Space Grotesk', sans-serif" }}>
                  Mechanical – Batch B
                </b>
              </span>
              <span className="nm">
                <span className="chip m" style={{ justifySelf: 'end' }}>
                  Scattered
                </span>
                <span className="chip n on" style={{ justifySelf: 'end' }}>
                  Organised
                </span>
              </span>
            </div>
            <div className="grid tilt">
              {scatterFiles.map((item) => (
                <div
                  key={item.newName}
                  className="fc sc"
                  style={
                    {
                      '--tx': item.tx,
                      '--ty': item.ty,
                      '--r': item.r,
                      '--d': item.d,
                      '--bt': item.bt,
                    } as React.CSSProperties
                  }
                >
                  <span className="ft" style={{ alignSelf: 'flex-start' }}>
                    {item.ft}
                  </span>
                  <span className="nm">
                    <b className="m" style={{ color: '#8A8A8A' }}>
                      {item.oldName}
                    </b>
                    <b className="n">{item.newName}</b>
                  </span>
                  <span className="sub">{item.owner}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="sec alt" id="features">
        <div className="c">
          <div data-r="u" style={{ maxWidth: 700 }}>
            <div className="eb">Built for the way students share</div>
            <h2 className="h2">More than file sharing. A better way to work together.</h2>
            <p className="p">
              Every part of FileShare is built around groups: who is in them, what they share and
              how easily it can be found again.
            </p>
          </div>
          <div className="two" style={{ marginTop: 56, alignItems: 'start' }}>
            <div className="tbs" data-r="l">
              {FEATURE_TABS.map((tab, i) => (
                <button
                  key={tab.title}
                  type="button"
                  className={`tb${activeTab === i ? ' on' : ''}`}
                  aria-pressed={activeTab === i}
                  onClick={() => handleSelectFeatureTab(i)}
                >
                  <b>{tab.title}</b>
                  <span>{tab.desc}</span>
                </button>
              ))}
            </div>
            <div
              className="card spl"
              data-r="r"
              style={{ minHeight: 470, '--d': '.15s' } as React.CSSProperties}
            >
              <div className="wb">
                <i />
                <i />
                <i />
                <span id="wt">{TAB_TITLES[activeTab]}</span>
                <em>Example data</em>
              </div>

              {/* Panel 0: Group-Based Workspaces */}
              <div className={`pn${activeTab === 0 ? ' on' : ''}`}>
                <div className="split">
                  <div className="gl" id="gl">
                    {DEMO_GROUPS.map((g, i) => (
                      <button
                        key={g.name}
                        type="button"
                        className={`gb${selectedGroup === i ? ' on' : ''}`}
                        aria-pressed={selectedGroup === i}
                        onClick={() => setSelectedGroup(i)}
                      >
                        {g.name}
                        <span>{g.role}</span>
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className="wh">
                      <b
                        key={`gn-${selectedGroup}`}
                        id="gn"
                        className="sw2"
                        style={{
                          font: "600 16px/1.25 'Space Grotesk', sans-serif",
                          minWidth: 0,
                        }}
                      >
                        {activeGroup.name}
                      </b>
                      <span
                        key={`gm-${selectedGroup}`}
                        className="chip sw2"
                        id="gm"
                        style={{ cursor: 'default' }}
                      >
                        {activeGroup.members} members
                      </span>
                    </div>
                    <div className="fl" id="gf">
                      {activeGroup.files.map((f, i) => (
                        <div
                          key={`${selectedGroup}-${f[1]}`}
                          className="f rw"
                          style={{ '--i': i } as React.CSSProperties}
                        >
                          <span className="ft">{f[0]}</span>
                          <b>{f[1]}</b>
                          <span className="sub mla">{f[2]}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Panel 1: Permanent Invite Codes */}
              <div className={`pn${activeTab === 1 ? ' on' : ''}`}>
                <div className="th">Invitation code</div>
                <div className="code">
                  <span id="cd">MECH-B7-4821</span>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn bo"
                    id="cp"
                    style={{ height: 40 }}
                    onClick={handleCopyCode}
                  >
                    {copiedLabel}
                  </button>
                  <span className="sub" id="cps" role="status" aria-live="polite">
                    {copyStatus}
                  </span>
                </div>
                <p className="sub" style={{ fontSize: 14, lineHeight: 1.6, margin: '18px 0 0' }}>
                  The code is permanent, so a classmate can join whenever they need to.
                </p>
              </div>

              {/* Panel 2: Member-Wise File Discovery */}
              <div className={`pn${activeTab === 2 ? ' on' : ''}`}>
                <div className="th">Browse by member</div>
                <div className="ctl" id="mbs">
                  {DEMO_MEMBERS.map((m, i) => (
                    <button
                      key={m.name}
                      type="button"
                      className={`mb${selectedMember === i ? ' on' : ''}`}
                      aria-pressed={selectedMember === i}
                      onClick={() => setSelectedMember(i)}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <div className="wh">
                  <span key={`mn-${selectedMember}`} className="sub sw2" id="mn">
                    Showing uploads by {activeMember.name}
                  </span>
                  <span
                    key={`mc-${selectedMember}`}
                    className="chip sw2"
                    id="mc"
                    style={{ cursor: 'default' }}
                  >
                    {activeMember.files.length} {activeMember.files.length > 1 ? 'files' : 'file'}
                  </span>
                </div>
                <div className="fl" id="mf">
                  {activeMember.files.map((f, i) => (
                    <div
                      key={`${selectedMember}-${f[1]}`}
                      className="f rw"
                      style={{ '--i': i } as React.CSSProperties}
                    >
                      <span className="ft">{f[0]}</span>
                      <b>{f[1]}</b>
                      <span className="sub mla">Uploaded by {activeMember.name}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Panel 3: Powerful File Organisation */}
              <div className={`pn${activeTab === 3 ? ' on' : ''}`}>
                <input
                  className="si"
                  id="q"
                  type="search"
                  placeholder="Search files or members…"
                  aria-label="Search demo files"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="ctl" id="tf">
                  {TYPE_FILTERS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chip${typeFilter === t ? ' on' : ''}`}
                      aria-pressed={typeFilter === t}
                      onClick={() => setTypeFilter(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="ctl" style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className="chip"
                    id="sr"
                    onClick={() => setSortByType((s) => !s)}
                  >
                    Sort: {sortByType ? 'Type' : 'Name'}
                  </button>
                  <span className="vt">
                    <button
                      type="button"
                      className={`chip${viewMode === 'g' ? ' on' : ''}`}
                      id="vg"
                      aria-pressed={viewMode === 'g'}
                      onClick={() => setViewMode('g')}
                    >
                      Grid
                    </button>
                    <button
                      type="button"
                      className={`chip${viewMode === 'l' ? ' on' : ''}`}
                      id="vl"
                      aria-pressed={viewMode === 'l'}
                      onClick={() => setViewMode('l')}
                    >
                      List
                    </button>
                  </span>
                </div>
                <div id="of" className={viewMode === 'g' ? 'gv' : 'lv'}>
                  {filteredDemoFiles.length > 0 ? (
                    filteredDemoFiles.map((f, i) => (
                      <div
                        key={`${f[1]}-${viewMode}-${sortByType}-${typeFilter}-${searchQuery}`}
                        className="f rw"
                        style={{ '--i': i } as React.CSSProperties}
                      >
                        <span className="ft">{f[0]}</span>
                        <b>{f[1]}</b>
                        <span className="sub mla">{f[2]}</span>
                      </div>
                    ))
                  ) : (
                    <div className="sub" style={{ padding: '24px 0' }}>
                      No demo files match your search.
                    </div>
                  )}
                </div>
                <div className="sub" id="oc" style={{ marginTop: 10 }}>
                  {filteredDemoFiles.length} of {DEMO_FILES.length} demo files
                </div>
              </div>

              {/* Panel 4: Upload, Preview and Download */}
              <div className={`pn${activeTab === 4 ? ' on' : ''}`}>
                <div className="th">Share with your group</div>
                <div className="f" style={{ marginTop: 14 }}>
                  <span className="ft">PDF</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <b>Practical_4.pdf</b>
                      <span id="upp" className="mono" style={{ color: '#FF7A1A', fontSize: 12 }}>
                        {uploadDone ? 'Uploaded (demo)' : `${uploadPct}%`}
                      </span>
                    </div>
                    <div className="bar" style={{ marginTop: 8 }}>
                      <i id="upb" style={{ width: `${uploadPct}%` }} />
                    </div>
                  </div>
                </div>
                <div className="ctl">
                  <button type="button" className="chip" id="rp" onClick={runUploadDemo}>
                    ↻ Replay upload
                  </button>
                  <button
                    type="button"
                    className="chip"
                    id="pv"
                    disabled={!uploadDone}
                    onClick={() => setPreviewOpen((p) => !p)}
                  >
                    {previewOpen ? 'Close preview' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    className="chip"
                    id="dl"
                    disabled={!uploadDone}
                    onClick={() => {
                      setUploadMsg('Demo only: no file is downloaded.');
                      if (uploadMsgTimerRef.current) window.clearTimeout(uploadMsgTimerRef.current);
                      uploadMsgTimerRef.current = window.setTimeout(() => {
                        setUploadMsg(
                          'Preview works for supported file formats. This is a demo; nothing is uploaded.'
                        );
                      }, 2600);
                    }}
                  >
                    Download
                  </button>
                </div>
                <div className="pvw" id="pvw" hidden={!previewOpen}>
                  <div className="th">Demo preview · Practical_4.pdf</div>
                  <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
                    <div style={{ height: 12, width: '55%', borderRadius: 4, background: '#303030' }} />
                    <div style={{ height: 8, borderRadius: 4, background: '#282828' }} />
                    <div style={{ height: 8, width: '90%', borderRadius: 4, background: '#282828' }} />
                    <div style={{ height: 8, width: '75%', borderRadius: 4, background: '#282828' }} />
                  </div>
                </div>
                <p
                  className="sub"
                  id="dmsg"
                  role="status"
                  aria-live="polite"
                  style={{ margin: '10px 0 0' }}
                >
                  {uploadMsg}
                </p>
              </div>

              {/* Panel 5: AI-Powered Study Assistant */}
              <div className={`pn${activeTab === 5 ? ' on' : ''}`}>
                <div className="stl mono">
                  <span className={`sd${miniLoading ? ' run' : ''}`} id="msd" />
                  <span id="ms">
                    {miniLoading ? 'Analysing example document…' : 'Study material ready · example'}
                  </span>
                </div>
                <div className="ctl" id="mcs">
                  {MINI_AI_CHIPS.map((c, idx) => (
                    <button
                      key={c.label}
                      type="button"
                      className={`chip${miniChipIdx === idx ? ' on' : ''}`}
                      aria-pressed={miniChipIdx === idx}
                      onClick={() => {
                        setMiniChipIdx(idx);
                        setMiniMcqChoice(null);
                        if (miniTimerRef.current) window.clearTimeout(miniTimerRef.current);
                        setMiniLoading(false);
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div
                  key={`mo-${miniChipIdx}-${miniLoading}`}
                  className="f sw2"
                  id="mo"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 8,
                    minHeight: 150,
                    lineHeight: 1.6,
                    fontSize: 14,
                  }}
                >
                  {!miniLoading && (
                    <>
                      <div className="th">{AI_CHIPS[MINI_AI_CHIPS[miniChipIdx].aiIndex]}</div>
                      {renderAiOutputBody(
                        MINI_AI_CHIPS[miniChipIdx].aiIndex,
                        miniMcqChoice,
                        setMiniMcqChoice
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="sub" style={{ marginTop: 18 }}>
                Example data, shown for illustration. Controls are local to this page.
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="how">
        <div className="c">
          <div data-r="u" style={{ textAlign: 'center', margin: '0 auto' }}>
            <div className="eb">Your workspace starts here</div>
            <h2 className="h2">From a group code to a shared library.</h2>
          </div>
          <div className="tl">
            <div className="st" data-r="u">
              <div className="card lift spl">
                <div className="hd">
                  <span className="ic">
                    <svg
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      fill="none"
                      stroke="#FF7A1A"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 21a8 8 0 0 1 16 0" />
                    </svg>
                  </span>
                  <div className="num">01</div>
                </div>
                <h3 style={{ font: "600 24px 'Space Grotesk', sans-serif", margin: '8px 0' }}>
                  Create Your Account
                </h3>
                <p className="p" style={{ margin: 0, fontSize: 15 }}>
                  Register with your email, verify your account and enter your FileShare workspace.
                </p>
              </div>
              <div className="mid">
                <i />
                <u />
              </div>
              <div className="sp" />
            </div>

            <div className="st" data-r="u">
              <div className="sp" />
              <div className="mid">
                <i />
                <u />
              </div>
              <div className="card lift spl">
                <div className="hd">
                  <span className="ic">
                    <svg
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      fill="none"
                      stroke="#FF7A1A"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="8" cy="15" r="4" />
                      <path d="M11 12l9-9M16 7l3 3" />
                    </svg>
                  </span>
                  <div className="num">02</div>
                </div>
                <h3 style={{ font: "600 24px 'Space Grotesk', sans-serif", margin: '8px 0' }}>
                  Create or Join a Group
                </h3>
                <p className="p" style={{ margin: 0, fontSize: 15 }}>
                  Start a space for your class or join an existing group using its invitation code.
                </p>
              </div>
            </div>

            <div className="st" data-r="u">
              <div className="card lift spl">
                <div className="hd">
                  <span className="ic">
                    <svg
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      fill="none"
                      stroke="#FF7A1A"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    </svg>
                  </span>
                  <div className="num">03</div>
                </div>
                <h3 style={{ font: "600 24px 'Space Grotesk', sans-serif", margin: '8px 0' }}>
                  Share and Discover
                </h3>
                <p className="p" style={{ margin: 0, fontSize: 15 }}>
                  Upload your resources, explore what classmates have shared and find the material
                  your group needs.
                </p>
              </div>
              <div className="mid">
                <i />
                <u />
              </div>
              <div className="sp" />
            </div>
          </div>
        </div>
      </section>

      <section className="sec alt" id="security">
        <div className="c two">
          <div data-r="l">
            <div className="eb">Access that makes sense</div>
            <h2 className="h2">Your resources stay within your groups.</h2>
            <p className="p">
              FileShare combines authenticated accounts with group membership permissions, so access
              to shared resources follows the groups you’re part of.
            </p>
            <p className="sub" style={{ margin: '18px 0 0', fontSize: 14 }}>
              Select a role to see how access changes.
            </p>
            <div className="rbs" id="rbs">
              {ROLES.map((r, i) => (
                <button
                  key={r.label}
                  type="button"
                  className={`rb${roleIdx === i ? ' on' : ''}`}
                  aria-pressed={roleIdx === i}
                  onClick={() => handleSelectRole(i)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div className="card spl" data-r="r" style={{ '--d': '.15s' } as React.CSSProperties}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <svg
                  className={`lk${isRoleOpen ? ' open' : ''}`}
                  id="lk"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path className="sh" d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
                <b style={{ font: "600 18px 'Space Grotesk', sans-serif" }}>Thermo Lab Crew</b>
              </div>
              <span className={`stt${isRoleOpen ? ' on' : ''}`} id="stt">
                {activeRole.status}
              </span>
            </div>
            <p
              id="msg"
              style={{
                color: '#AAAAAA',
                fontSize: 15,
                lineHeight: 1.6,
                margin: '14px 0 16px',
                minHeight: 72,
                transition: 'opacity .2s',
                opacity: roleMsgFading ? 0 : 1,
              }}
            >
              {displayedRoleMsg}
            </p>
            <div className={`vault${isRoleOpen ? ' open' : ''}`} id="vt">
              <div className="f">
                <span className="ft">PDF</span>Heat_Transfer_Notes.pdf
              </div>
              <div className="f">
                <span className="ft">PDF</span>Practical_4.pdf
              </div>
              <div className="f">
                <span className="ft">DOC</span>Assignment_2.docx
              </div>
            </div>
            <div className="sub mono" id="acts" style={{ marginBottom: 12 }}>
              {isRoleOpen
                ? `Available actions: ${activeActions.join(' · ')}`
                : 'Available actions: none'}
            </div>
            {permLabels.map((perm, j) => (
              <div
                key={perm}
                className={`pr${activeRole.perms[j] ? ' on' : ''}`}
                style={{ transitionDelay: `${j * 70}ms` }}
              >
                <b style={{ transitionDelay: `${j * 70}ms` }}>✓</b>
                {perm}
              </div>
            ))}
            <div className="sub" style={{ marginTop: 14 }}>
              Example group, shown for illustration.
            </div>
          </div>
        </div>
      </section>

      <section className="sec" id="ai">
        <div className="c">
          <div data-r="u" style={{ maxWidth: 760 }}>
            <div className="eb">Study beyond the document</div>
            <h2 className="h2">Don’t just collect notes. Learn from them.</h2>
            <p className="p">
              Turn supported study PDFs into structured learning material. Explore detailed
              explanations, uncover important concepts, practise exam-style questions and revise
              with AI-generated notes. Have a conversation with your document whenever you need
              clarity.
            </p>
          </div>
          <div className="two two-ai">
            <div
              ref={aiDocRef}
              className="card spl"
              id="aiDoc"
              data-r="l"
            >
              <div key={`scan-${scanAnimKey}`} className={`scan${scanAnimKey > 0 ? ' go' : ''}`} />
              <div className="f">
                <span className="ft">PDF</span>
                <b>Heat_Transfer_Notes.pdf</b>
              </div>
              <div style={{ display: 'grid', gap: 14, marginTop: 24 }}>
                <div className="dl" style={{ '--d': '0s' } as React.CSSProperties} />
                <div className="dl h" style={{ '--d': '.2s' } as React.CSSProperties} />
                <div className="dl h" style={{ '--d': '.4s', width: '80%' } as React.CSSProperties} />
                <div className="dl" style={{ '--d': '.6s', width: '94%' } as React.CSSProperties} />
                <div className="dl" style={{ '--d': '.8s', width: '60%' } as React.CSSProperties} />
                <div className="dl h" style={{ '--d': '1s', width: '88%' } as React.CSSProperties} />
                <div className="dl" style={{ '--d': '1.2s', width: '72%' } as React.CSSProperties} />
              </div>
              <div className="stl mono">
                <span className={`sd${aiDocScanning ? ' run' : ''}`} id="sdp" />
                <span id="stx">{aiDocStatus}</span>
                <span className="mla" style={{ display: 'flex', gap: 4 }}>
                  {[0, 1, 2, 3, 4].map((pIdx) => (
                    <i key={pIdx} className={`pgi${pIdx < aiPagesLit ? ' lit' : ''}`} />
                  ))}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                {AI_CHIPS.map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    className={`chip ac${aiActiveChip === idx ? ' on' : ''}`}
                    aria-pressed={aiActiveChip === idx}
                    onClick={() => handleSelectAiChip(idx)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div
                key={`out-${aiOutputKey}`}
                className={`f${aiOutputKey > 0 ? ' sw' : ''}`}
                id="out"
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 8,
                  marginTop: 16,
                  minHeight: 132,
                  lineHeight: 1.6,
                  fontSize: 14,
                }}
              >
                {aiMode === 'waiting' && (
                  <>
                    <div className="th">Study material</div>
                    <span className="sub">Example document loading…</span>
                  </>
                )}
                {aiMode === 'typing' && (
                  <>
                    <div className="th">Complete summary</div>
                    {aiTypedText ? (
                      <span id="ty">{aiTypedText}</span>
                    ) : (
                      <span id="ty" className="sub">
                        Waiting for analysis…
                      </span>
                    )}
                  </>
                )}
                {aiMode === 'chip' && (
                  <>
                    <div className="th">{AI_CHIPS[aiActiveChip]}</div>
                    {renderAiOutputBody(aiActiveChip, aiDocMcqChoice, setAiDocMcqChoice)}
                  </>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <span className="sub">Example output, shown for illustration.</span>
                <button
                  type="button"
                  className="chip"
                  id="rp2"
                  onClick={() => {
                    playAiDoc();
                    playAiChat();
                  }}
                >
                  ↻ Replay demo
                </button>
              </div>
            </div>

            <div
              className="card spl"
              id="aiChat"
              data-r="r"
              style={{ '--d': '.2s' } as React.CSSProperties}
            >
              <div className="th">Study chat · example conversation</div>
              <div className="chat" id="chat">
                <div className={`f bub q${visibleBubbles[0] ? ' show' : ''}`}>
                  Which mode of heat transfer doesn’t need a medium?
                </div>
                <div
                  className={`f bub a ty${visibleBubbles[1] ? ' show' : ''}`}
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </div>
                <div className={`f bub a${visibleBubbles[2] ? ' show' : ''}`}>
                  Radiation. Conduction and convection both need matter to carry the heat.
                </div>
                <div className={`f bub q${visibleBubbles[3] ? ' show' : ''}`}>
                  Quiz me on this chapter.
                </div>
                <div
                  className={`f bub a ty${visibleBubbles[4] ? ' show' : ''}`}
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </div>
                <div
                  className={`f bub a${visibleBubbles[5] ? ' show' : ''}`}
                  style={{ flexDirection: 'column', alignItems: 'flex-start' }}
                >
                  <span>Q1. Heat from the Sun reaches Earth mainly by…</span>
                  <span className="sub">A · Conduction &nbsp;&nbsp; B · Convection &nbsp;&nbsp; C · Radiation</span>
                </div>
              </div>
            </div>
          </div>

          <div className="row3">
            <div className="card lift spl" data-r="u">
              <div className="th">Key concepts</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                <span className="kc">Conduction</span>
                <span className="kc">Convection</span>
                <span className="kc">Radiation</span>
              </div>
            </div>
            <div
              className="card lift spl"
              data-r="u"
              style={{ '--d': '.15s' } as React.CSSProperties}
            >
              <div className="th">Exam question</div>
              <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.6 }}>
                Explain the three modes of heat transfer, giving one everyday example of each. (5
                marks)
              </p>
            </div>
            <div
              className="card lift spl"
              data-r="u"
              style={{ '--d': '.3s' } as React.CSSProperties}
            >
              <div className="th">MCQ</div>
              <p style={{ margin: '12px 0 10px', fontSize: 15 }}>
                Heat from the Sun reaches Earth mainly by…
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { label: 'A · Conduction', correct: false },
                  { label: 'B · Convection', correct: false },
                  { label: 'C · Radiation', correct: true },
                ].map((opt, idx) => (
                  <button
                    key={opt.label}
                    type="button"
                    className={`chip opt${
                      cardMcqChoice === idx ? (opt.correct ? ' ok' : ' no') : ''
                    }`}
                    onClick={() => setCardMcqChoice(idx)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="sec alt"
        style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}
      >
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: -220,
            width: 900,
            height: 420,
            transform: 'translateX(-50%)',
            background: 'radial-gradient(closest-side, rgba(255,122,26,.2), transparent)',
            pointerEvents: 'none',
          }}
        />
        <div className="c" data-r="s" style={{ position: 'relative' }}>
          <h2
            className="h2"
            style={{
              fontSize: 'clamp(34px,5.4vw,72px)',
              letterSpacing: '-.04em',
              maxWidth: 900,
              margin: '0 auto',
              textWrap: 'balance',
            }}
          >
            Your group’s knowledge deserves more than a chat.
          </h2>
          <p className="p" style={{ margin: '24px auto 0' }}>
            Bring your classmates together, organise shared resources and make every useful upload
            easier to discover.
          </p>
          <div style={{ marginTop: 34 }}>
            <a
              className="btn bo mag"
              href={getStartedTarget}
              style={{ height: 54, padding: '0 34px' }}
              onClick={(e) => handleRouteLink(e, getStartedTarget)}
            >
              Create Your Workspace
              <span className="ar" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>
      </section>

      <footer style={{ padding: '48px 0 36px' }}>
        <div
          className="c"
          data-r="u"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 40,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ maxWidth: 320 }}>
            <b style={{ font: "600 20px 'Space Grotesk', sans-serif" }}>FileShare</b>
            <p className="sub" style={{ fontSize: 14, lineHeight: 1.6, color: '#AAAAAA', marginTop: 12 }}>
              FileShare — a shared space for college resources, study groups and collaborative
              learning.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 70, fontSize: 14, color: '#AAAAAA', lineHeight: 2.1 }}>
            <div>
              <div className="th">Navigation</div>
              <a href="#top" onClick={(e) => handleSectionScroll(e, 'top')}>
                Home
              </a>
              <br />
              <a href="#features" onClick={(e) => handleSectionScroll(e, 'features')}>
                Features
              </a>
              <br />
              <a href="#how" onClick={(e) => handleSectionScroll(e, 'how')}>
                How It Works
              </a>
              <br />
              <a href="#security" onClick={(e) => handleSectionScroll(e, 'security')}>
                Security
              </a>
              <br />
              <a href="#ai" onClick={(e) => handleSectionScroll(e, 'ai')}>
                AI Study Assistant
              </a>
            </div>
            <div>
              <div className="th">Resources &amp; Legal</div>
              <a href="/docs" onClick={(e) => handleRouteLink(e, '/docs')}>
                Documentation
              </a>
              <br />
              <a href="/faq" onClick={(e) => handleRouteLink(e, '/faq')}>
                FAQ
              </a>
              <br />
              <a href="/about" onClick={(e) => handleRouteLink(e, '/about')}>
                About
              </a>
              <br />
              <a href="/feedback" onClick={(e) => handleRouteLink(e, '/feedback')}>
                Feedback &amp; Support
              </a>
              <br />
              <a href="/contact" onClick={(e) => handleRouteLink(e, '/contact')}>
                Contact
              </a>
              <br />
              <a href="/privacy-policy" onClick={(e) => handleRouteLink(e, '/privacy-policy')}>
                Privacy Policy
              </a>
              <br />
              <a href="/terms" onClick={(e) => handleRouteLink(e, '/terms')}>
                Terms of Service
              </a>
            </div>
            <div>
              <div className="th">Account</div>
              <a href={signInTarget} onClick={(e) => handleRouteLink(e, signInTarget)}>
                Sign In
              </a>
              <br />
              <a href={getStartedTarget} onClick={(e) => handleRouteLink(e, getStartedTarget)}>
                Create Account
              </a>
            </div>
          </div>
          <div className="sub" style={{ width: '100%' }}>
            © 2026 FileShare. All rights reserved.
          </div>
        </div>
      </footer>

      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <div ref={spotRef} className="fs-landing-spot" id="spot" aria-hidden="true" />
            <button
              ref={topBtnRef}
              type="button"
              className="fs-landing-top"
              id="topBtn"
              aria-label="Back to top"
              onClick={handleBackToTop}
            >
              ↑
            </button>
          </>,
          document.body
        )}
    </div>
  );
}
