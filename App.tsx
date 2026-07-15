
import React, { useEffect, useRef, useState } from 'react';
import { Rocket, Zap, Layout, PlusCircle, Search, PenTool, Package, AlertTriangle } from 'lucide-react';
import { Button } from './components/ui/Button';
import { useToast } from './components/ui/Toast';
import { GenerationProgress } from './components/GenerationProgress';
import { Editor } from './components/Editor';
import { Library } from './components/Library';
import { AssetPackage, AssetChapter, GenerationStatus, GenerationStep, StoredAsset } from './types';
import {
  performMarketResearch,
  generateTitleAndOutline,
  writeChapter,
  generateCoverImage,
  generateValueStack,
  generateSalesAssets,
  isApiKeyConfigured
} from './services/geminiService';
import { saveToLibrary, storedToAsset } from './services/storage';

const PIPELINE_STEPS: GenerationStep[] = [
  { id: 1, label: 'Analyzing Market Pain Points (Gemini 3 Pro)', status: 'pending' },
  { id: 2, label: 'Engineering $100M Hormozi Offer', status: 'pending' },
  { id: 3, label: 'Constructing Title & Strategic Outline', status: 'pending' },
  { id: 4, label: 'Designing Premium Cover Art (Imagen 4)', status: 'pending' },
  { id: 5, label: 'Drafting High-Conversion Chapters', status: 'pending' },
  { id: 6, label: 'Building Value Stack (Bonuses & OTO)', status: 'pending' },
  { id: 7, label: 'Writing Sales Page & Launch Kit', status: 'pending' },
  { id: 8, label: 'Finalizing Asset Package', status: 'pending' },
];

const EXAMPLE_NICHES = ['Wedding Photography', 'Keto Meal Prep', 'Freelance Copywriting', 'Home Barista', 'Etsy Sellers'];

const HOW_IT_WORKS = [
  { icon: Search, title: '1. Research', desc: 'Gemini profiles the exact buyer, their pain points, objections, and the offer angle that converts.' },
  { icon: PenTool, title: '2. Create', desc: 'An 8-chapter ebook is written with full context, plus premium cover art from Imagen 4.' },
  { icon: Package, title: '3. Package & Sell', desc: 'Bonuses, workbook, OTO upsell, pricing ladder, sales page, and a 5-email launch sequence.' },
];

function App() {
  const [view, setView] = useState<'home' | 'generating' | 'editor' | 'library'>('home');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<GenerationStatus>(GenerationStatus.IDLE);
  const [activeStep, setActiveStep] = useState(1);
  const [generatedAsset, setGeneratedAsset] = useState<AssetPackage | null>(null);
  const { toast } = useToast();
  const saveTimer = useRef<number | null>(null);

  const apiKeyMissing = !isApiKeyConfigured();

  // Auto-save edits to the library (debounced) so work survives a refresh.
  useEffect(() => {
    if (!generatedAsset || view !== 'editor') return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { saveToLibrary(generatedAsset); }, 1200);
    return () => { if (saveTimer.current) window.clearTimeout(saveTimer.current); };
  }, [generatedAsset, view]);

  const handleGenerate = async (nicheOverride?: string) => {
    const niche = (nicheOverride ?? keyword).trim();
    if (!niche) return;
    if (apiKeyMissing) {
      toast('error', 'No Gemini API key configured. Set GEMINI_API_KEY in .env.local and restart.');
      return;
    }

    setKeyword(niche);
    setView('generating');
    setStatus(GenerationStatus.RESEARCHING);
    setActiveStep(1);

    try {
      // --- STEP 1 & 2: Research & Offer (one deep "thinking" call for coherence) ---
      const researchData = await performMarketResearch(niche);

      setActiveStep(2);
      await new Promise(r => setTimeout(r, 700)); // UX pacing

      setActiveStep(3);
      setStatus(GenerationStatus.STRUCTURING);

      // --- STEP 3: Title & Outline ---
      const structureData = await generateTitleAndOutline(niche, researchData);
      const outline = structureData.outline || [];
      if (outline.length === 0) throw new Error('The outline came back empty.');

      setActiveStep(4);
      setStatus(GenerationStatus.DESIGNING);

      // --- STEP 4: Cover Art (non-fatal — the package still works without it) ---
      const coverPrompt = structureData.coverImagePrompt || `Minimalist cover for ${structureData.selectedTitle}, ${niche}`;
      let coverImage: string | null = null;
      try {
        coverImage = await generateCoverImage(coverPrompt, '3:4');
      } catch (e) {
        console.error('Cover generation failed:', e);
        toast('info', 'Cover art failed to generate — you can retry it from the editor.');
      }

      setActiveStep(5);
      setStatus(GenerationStatus.DRAFTING);

      // --- STEP 5: Chapters (parallel, per-chapter failure recovery) ---
      const audience = researchData.audienceProfile?.who || 'General Audience';
      const dreamOutcome = researchData.hormoziOffer?.dreamOutcome || niche;
      const outlineTitles = outline.map(s => s.title);

      const results = await Promise.allSettled(outline.map((section, index) =>
        writeChapter({
          chapterTitle: section.title,
          purpose: section.purpose || '',
          bullets: section.bullets || [],
          chapterIndex: index,
          totalChapters: outline.length,
          bookTitle: structureData.selectedTitle,
          audience,
          dreamOutcome,
          outlineTitles,
        })
      ));

      const chapters: AssetChapter[] = results.map((result, index) => (
        result.status === 'fulfilled'
          ? { title: outline[index].title, content: result.value }
          : { title: outline[index].title, content: '*This chapter failed to generate. Use the Rewrite button to try again.*', failed: true }
      ));

      if (chapters.every(c => c.failed)) throw new Error('All chapters failed to generate.');
      const failedCount = chapters.filter(c => c.failed).length;
      if (failedCount > 0) {
        toast('info', `${failedCount} chapter${failedCount > 1 ? 's' : ''} failed — rewrite them from the editor.`);
      }

      setActiveStep(6);
      // --- STEP 6: Value Stack (has an internal fallback) ---
      const valueStack = await generateValueStack(structureData.selectedTitle, niche, researchData);

      setActiveStep(7);
      setStatus(GenerationStatus.PACKAGING);

      // --- STEP 7: Sales & Launch Kit (non-fatal — can be generated later in the editor) ---
      let salesAssets = null;
      try {
        salesAssets = await generateSalesAssets({
          title: structureData.selectedTitle,
          subtitle: structureData.subtitle,
          keyword: niche,
          research: researchData,
          valueStack,
        });
      } catch (e) {
        console.error('Sales kit generation failed:', e);
        toast('info', 'Launch kit failed to generate — you can retry it from the Sales & Launch Kit tab.');
      }

      setActiveStep(8);
      setStatus(GenerationStatus.FINALIZING);
      await new Promise(r => setTimeout(r, 900));

      const newAsset: AssetPackage = {
        id: Date.now().toString(),
        keyword: niche,
        title: structureData.selectedTitle || 'Untitled Asset',
        subtitle: structureData.subtitle || 'A Complete Guide',
        targetAudience: audience,
        painPoints: researchData.painPoints || [],
        dreamOutcome,
        coverImageBase64: coverImage,
        coverImagePrompt: coverPrompt,
        chapters,
        outline,
        valueStack,
        salesAssets,
        createdAt: new Date()
      };

      setGeneratedAsset(newAsset);
      await saveToLibrary(newAsset);

      setView('editor');
      setStatus(GenerationStatus.COMPLETED);
      toast('success', `"${newAsset.title}" is ready.`);

    } catch (error) {
      console.error(error);
      setStatus(GenerationStatus.FAILED);
      const message = error instanceof Error ? error.message : 'Unknown error';
      toast('error', `Generation failed: ${message}`);
      setView('home');
    }
  };

  const openFromLibrary = (stored: StoredAsset) => {
    setGeneratedAsset(storedToAsset(stored));
    setView('editor');
  };

  const startNew = () => {
    setKeyword('');
    setView('home');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30">
      {/* Navbar */}
      <nav className="h-16 border-b border-slate-800 bg-slate-950/80 backdrop-blur fixed w-full top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-full flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={startNew}>
            <div className="bg-gradient-to-br from-indigo-500 to-purple-600 p-2 rounded-lg">
              <Rocket size={20} className="text-white" />
            </div>
            <span className="font-bold text-xl tracking-tight">AI Asset Sprint</span>
          </div>

          <div className="flex items-center gap-3">
            {generatedAsset && view !== 'editor' && view !== 'generating' && (
              <button onClick={() => setView('editor')} className="text-sm text-slate-400 hover:text-white transition-colors">
                Current Draft
              </button>
            )}
            <button
              onClick={() => setView('library')}
              className={`flex items-center gap-1.5 text-sm transition-colors ${view === 'library' ? 'text-white' : 'text-slate-400 hover:text-white'}`}
            >
              <Layout size={18} /> Library
            </button>
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-pink-500 to-orange-400 ring-2 ring-slate-800"></div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="pt-20 flex-1 relative overflow-hidden">

        {/* Background Ambience */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-indigo-600/20 rounded-full blur-[120px] -z-10 pointer-events-none" />

        {view === 'home' && (
          <div className="max-w-4xl mx-auto px-6 py-16 text-center">
            {apiKeyMissing && (
              <div className="flex items-center gap-3 text-left bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 mb-8 text-sm text-amber-200">
                <AlertTriangle size={18} className="shrink-0 text-amber-400" />
                <span>
                  No Gemini API key detected. Add <code className="bg-slate-900 px-1.5 py-0.5 rounded text-amber-300">GEMINI_API_KEY=...</code> to <code className="bg-slate-900 px-1.5 py-0.5 rounded text-amber-300">.env.local</code> and restart the dev server.
                </span>
              </div>
            )}

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-medium mb-8">
              <Zap size={12} fill="currentColor" />
              POWERED BY GEMINI 3 PRO & IMAGEN 4
            </div>

            <h1 className="text-5xl md:text-7xl font-bold mb-6 tracking-tight bg-clip-text text-transparent bg-gradient-to-b from-white via-slate-200 to-slate-500">
              Build a $100M Offer <br /> in 3 Minutes.
            </h1>

            <p className="text-lg text-slate-400 mb-10 max-w-2xl mx-auto">
              One keyword in. A complete, sellable product out: an 8-chapter ebook, premium cover art,
              bonuses &amp; workbook, an OTO upsell, a 3-tier pricing ladder, sales page copy, and a 5-email launch sequence.
            </p>

            <div className="max-w-2xl mx-auto relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-xl blur opacity-25 group-hover:opacity-50 transition duration-1000"></div>
              <div className="relative bg-slate-900 p-2 rounded-xl border border-slate-800 flex items-center gap-2 shadow-2xl">
                <div className="pl-4">
                  <PlusCircle className="text-slate-500" />
                </div>
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Enter your niche (e.g. 'Wedding Photography', 'Keto Diet')..."
                  className="flex-1 bg-transparent border-none focus:ring-0 text-lg text-white placeholder-slate-500 h-12 focus:outline-none min-w-0"
                  onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
                />
                <Button size="lg" onClick={() => handleGenerate()} disabled={!keyword.trim()}>
                  Start Sprint
                </Button>
              </div>
            </div>

            {/* Clickable example niches */}
            <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
              <span className="text-xs text-slate-500">Try:</span>
              {EXAMPLE_NICHES.map(niche => (
                <button
                  key={niche}
                  onClick={() => handleGenerate(niche)}
                  className="px-3 py-1 text-xs rounded-full bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-indigo-500/50 transition-colors"
                >
                  {niche}
                </button>
              ))}
            </div>

            {/* How it works */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-20 text-left">
              {HOW_IT_WORKS.map((item, i) => (
                <div key={i} className="p-6 rounded-xl border border-slate-800 bg-slate-900/40 backdrop-blur hover:border-slate-600 transition-colors">
                  <div className="w-10 h-10 rounded-lg bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-4">
                    <item.icon size={20} />
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2">{item.title}</h3>
                  <p className="text-slate-400 text-sm leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>

            <p className="text-xs text-slate-600 mt-16">
              Every asset is saved to your Library automatically. Exports include a license page, table of contents, and upsell page.
            </p>
          </div>
        )}

        {view === 'generating' && (
          <div className="flex items-center justify-center min-h-[80vh]">
            <GenerationProgress steps={PIPELINE_STEPS} currentStepId={activeStep} />
          </div>
        )}

        {view === 'editor' && generatedAsset && (
          <Editor
            asset={generatedAsset}
            onUpdate={setGeneratedAsset}
          />
        )}

        {view === 'library' && (
          <Library onOpen={openFromLibrary} onNew={startNew} />
        )}

      </main>
    </div>
  );
}

export default App;
