
import React, { useEffect, useState } from 'react';
import { AssetPackage, AspectRatio } from '../types';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { useToast } from './ui/Toast';
import { Markdown } from './Markdown';
import {
  Sparkles, RefreshCw, Type, FileText, FileType, Gift, Crown, BookOpen,
  Eye, Pencil, Copy, Megaphone, Mail, Share2, Layers, AlertTriangle, Download
} from 'lucide-react';
import {
  editImageWithPrompt, quickTitleBrainstorm, generateCoverImage,
  writeChapter, generateSalesAssets
} from '../services/geminiService';
import { exportPDF, exportDOCX, exportLaunchKit } from '../services/exportService';

interface EditorProps {
  asset: AssetPackage;
  onUpdate: (updatedAsset: AssetPackage) => void;
}

type EditorTab = 'content' | 'commercial' | 'sales';

export const Editor: React.FC<EditorProps> = ({ asset, onUpdate }) => {
  const [activeChapter, setActiveChapter] = useState<number>(0);
  const [isEditingImage, setIsEditingImage] = useState(false);
  const [imagePrompt, setImagePrompt] = useState('');
  const [isRegeneratingTitle, setIsRegeneratingTitle] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRewritingChapter, setIsRewritingChapter] = useState(false);
  const [isGeneratingSales, setIsGeneratingSales] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('3:4');
  const [activeTab, setActiveTab] = useState<EditorTab>('content');
  const [previewMode, setPreviewMode] = useState(true);
  const { toast } = useToast();

  // Keep the selected chapter valid if the asset changes (e.g. loaded from library).
  useEffect(() => {
    if (activeChapter >= asset.chapters.length) setActiveChapter(0);
  }, [asset.id, asset.chapters.length, activeChapter]);

  const chapter = asset.chapters[activeChapter];

  const handleContentChange = (newContent: string) => {
    const updatedChapters = asset.chapters.map((c, i) =>
      i === activeChapter ? { ...c, content: newContent, failed: false } : c
    );
    onUpdate({ ...asset, chapters: updatedChapters });
  };

  const handleRewriteChapter = async () => {
    if (!chapter) return;
    setIsRewritingChapter(true);
    try {
      const section = asset.outline?.[activeChapter];
      const content = await writeChapter({
        chapterTitle: chapter.title,
        purpose: section?.purpose || `Deliver on the chapter title: ${chapter.title}`,
        bullets: section?.bullets || [],
        chapterIndex: activeChapter,
        totalChapters: asset.chapters.length,
        bookTitle: asset.title,
        audience: asset.targetAudience,
        dreamOutcome: asset.dreamOutcome,
        outlineTitles: asset.chapters.map(c => c.title),
      });
      const updatedChapters = asset.chapters.map((c, i) =>
        i === activeChapter ? { ...c, content, failed: false } : c
      );
      onUpdate({ ...asset, chapters: updatedChapters });
      toast('success', `Rewrote "${chapter.title}".`);
    } catch (e) {
      toast('error', 'Chapter rewrite failed. Please try again.');
    } finally {
      setIsRewritingChapter(false);
    }
  };

  const handleEditImage = async () => {
    if (!asset.coverImageBase64 || !imagePrompt) return;
    setIsEditingImage(true);
    try {
      const newImage = await editImageWithPrompt(asset.coverImageBase64, imagePrompt);
      onUpdate({ ...asset, coverImageBase64: newImage });
      setImagePrompt('');
      toast('success', 'Cover updated.');
    } catch (e) {
      toast('error', 'Failed to edit the cover image.');
    } finally {
      setIsEditingImage(false);
    }
  };

  const handleRegenerateCover = async () => {
    setIsEditingImage(true);
    try {
      const newImage = await generateCoverImage(asset.coverImagePrompt || asset.title, aspectRatio);
      onUpdate({ ...asset, coverImageBase64: newImage });
      toast('success', 'New cover generated.');
    } catch (e) {
      toast('error', 'Failed to generate a new cover.');
    } finally {
      setIsEditingImage(false);
    }
  };

  const handleMagicTitle = async () => {
    setIsRegeneratingTitle(true);
    const newTitle = await quickTitleBrainstorm(asset.title, asset.keyword);
    if (newTitle && newTitle !== asset.title) {
      onUpdate({ ...asset, title: newTitle });
      toast('success', 'Title punched up.');
    }
    setIsRegeneratingTitle(false);
  };

  const handleGenerateSalesKit = async () => {
    setIsGeneratingSales(true);
    try {
      const salesAssets = await generateSalesAssets({
        title: asset.title,
        subtitle: asset.subtitle,
        keyword: asset.keyword,
        research: {
          painPoints: asset.painPoints,
          solutions: [],
          marketAngle: '',
          audienceProfile: { who: asset.targetAudience, currentState: '', desiredState: asset.dreamOutcome, objections: [] },
          hormoziOffer: { dreamOutcome: asset.dreamOutcome, perceivedLikelihood: '', timeDelay: '', effortSacrifice: '' },
        },
        valueStack: asset.valueStack,
      });
      onUpdate({ ...asset, salesAssets });
      toast('success', 'Sales & launch kit generated.');
    } catch (e) {
      toast('error', 'Sales kit generation failed. Please try again.');
    } finally {
      setIsGeneratingSales(false);
    }
  };

  const runExport = async (kind: 'pdf' | 'docx') => {
    setIsExporting(true);
    try {
      if (kind === 'pdf') await exportPDF(asset);
      else await exportDOCX(asset);
      toast('success', `${kind.toUpperCase()} exported.`);
    } catch (e) {
      console.error(`${kind} export error`, e);
      toast('error', `${kind.toUpperCase()} export failed.`);
    } finally {
      setIsExporting(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('success', `${label} copied to clipboard.`);
    } catch {
      toast('error', 'Could not access the clipboard.');
    }
  };

  const updateValueStack = (patch: Partial<AssetPackage['valueStack']>) => {
    onUpdate({ ...asset, valueStack: { ...asset.valueStack, ...patch } });
  };

  const tabs: { id: EditorTab; label: string }[] = [
    { id: 'content', label: 'Ebook Content' },
    { id: 'commercial', label: 'Value Stack' },
    { id: 'sales', label: 'Sales & Launch Kit' },
  ];

  return (
    <div className="flex flex-col lg:flex-row h-auto lg:h-[calc(100vh-80px)] gap-4 p-4 max-w-[1600px] mx-auto">
      {/* Left: Content Editor */}
      <div className="w-full lg:w-3/5 flex flex-col gap-4 min-h-[70vh]">
        <Card className="flex-1 flex flex-col h-full overflow-hidden">
          <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-800 gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <Type className="text-indigo-400 shrink-0" size={20} />
              <h2
                className="text-xl font-bold text-white outline-none focus:border-b border-indigo-500 truncate"
                contentEditable
                suppressContentEditableWarning
                onBlur={(e) => onUpdate({ ...asset, title: e.currentTarget.textContent?.trim() || asset.title })}
              >
                {asset.title}
              </h2>
              <button
                onClick={handleMagicTitle}
                disabled={isRegeneratingTitle}
                title="Punch up the title with AI"
                className="p-1 hover:bg-slate-800 rounded-full text-yellow-400 transition-colors shrink-0"
              >
                <Sparkles size={16} className={isRegeneratingTitle ? "animate-spin" : ""} />
              </button>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="secondary" size="sm" onClick={() => runExport('docx')} isLoading={isExporting} className="border-indigo-500/30 hover:bg-indigo-900/20 text-indigo-200">
                <FileType size={16} className="mr-2" /> DOCX
              </Button>
              <Button variant="primary" size="sm" onClick={() => runExport('pdf')} isLoading={isExporting} className="bg-indigo-600 hover:bg-indigo-500">
                <FileText size={16} className="mr-2" /> PDF
              </Button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-4 mb-4 border-b border-slate-800 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`pb-2 text-sm font-medium whitespace-nowrap transition-colors ${activeTab === tab.id ? 'text-indigo-400 border-b-2 border-indigo-400' : 'text-slate-400 hover:text-white'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ------------------------------ CONTENT TAB ------------------------------ */}
          {activeTab === 'content' && (
            asset.chapters.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-slate-500">No chapters yet.</div>
            ) : (
              <>
                <div className="flex items-center gap-2 mb-4">
                  <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin flex-1">
                    {asset.chapters.map((chap, idx) => (
                      <button
                        key={idx}
                        onClick={() => setActiveChapter(idx)}
                        className={`px-3 py-1.5 text-sm whitespace-nowrap rounded-full transition-colors flex items-center gap-1.5 ${
                          activeChapter === idx
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                        }`}
                        title={chap.title}
                      >
                        {chap.failed && <AlertTriangle size={12} className="text-amber-400" />}
                        {idx + 1}. {chap.title.length > 18 ? `${chap.title.substring(0, 18)}…` : chap.title}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1 shrink-0 bg-slate-800 rounded-lg p-1">
                    <button
                      onClick={() => setPreviewMode(true)}
                      title="Preview"
                      className={`p-1.5 rounded-md transition-colors ${previewMode ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-white'}`}
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      onClick={() => setPreviewMode(false)}
                      title="Edit Markdown"
                      className={`p-1.5 rounded-md transition-colors ${!previewMode ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-white'}`}
                    >
                      <Pencil size={14} />
                    </button>
                  </div>
                  <Button variant="secondary" size="sm" onClick={handleRewriteChapter} isLoading={isRewritingChapter} title="Rewrite this chapter with AI">
                    <RefreshCw size={14} className="mr-1.5" /> Rewrite
                  </Button>
                </div>

                {chapter?.failed && (
                  <div className="mb-3 flex items-center gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                    <AlertTriangle size={16} className="shrink-0" />
                    This chapter failed to generate. Hit <strong>Rewrite</strong> to try again.
                  </div>
                )}

                {previewMode ? (
                  <div className="flex-1 w-full bg-slate-950 p-6 rounded-lg overflow-y-auto">
                    <p className="text-xs uppercase tracking-widest text-indigo-400 mb-1">Chapter {activeChapter + 1}</p>
                    <h3 className="text-2xl font-bold text-white mb-4">{chapter?.title}</h3>
                    <Markdown content={chapter?.content || ''} />
                  </div>
                ) : (
                  <textarea
                    className="flex-1 w-full bg-slate-950 p-4 rounded-lg text-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none font-mono text-sm leading-relaxed"
                    value={chapter?.content || ''}
                    onChange={(e) => handleContentChange(e.target.value)}
                  />
                )}
              </>
            )
          )}

          {/* ------------------------------ VALUE STACK TAB ------------------------------ */}
          {activeTab === 'commercial' && (
            <div className="flex-1 overflow-y-auto space-y-6 pr-2">
              {/* Pricing summary */}
              <div className="flex gap-4">
                <div className="flex-1 bg-slate-950/50 p-4 rounded-lg border border-emerald-500/20 text-center">
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Suggested Price</p>
                  <p className="text-2xl font-bold text-emerald-400">{asset.valueStack.suggestedPrice || '$27'}</p>
                </div>
                <div className="flex-1 bg-slate-950/50 p-4 rounded-lg border border-indigo-500/20 text-center">
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Total Stack Value</p>
                  <p className="text-2xl font-bold text-indigo-300">{asset.valueStack.totalValue || '—'}</p>
                </div>
              </div>

              {/* OTO Section */}
              <div className="bg-slate-950/50 p-4 rounded-lg border border-yellow-500/20">
                <div className="flex items-center gap-2 mb-3 text-yellow-400">
                  <Crown size={20} />
                  <h3 className="font-bold">One-Time Offer (OTO)</h3>
                  <span className="ml-auto text-xs text-slate-500">The upsell shown after checkout</span>
                </div>
                <div className="space-y-2">
                  <input
                    className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white text-sm"
                    value={asset.valueStack.oto.title}
                    onChange={(e) => updateValueStack({ oto: { ...asset.valueStack.oto, title: e.target.value } })}
                  />
                  <textarea
                    className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-slate-300 text-sm h-20"
                    value={asset.valueStack.oto.description}
                    onChange={(e) => updateValueStack({ oto: { ...asset.valueStack.oto, description: e.target.value } })}
                  />
                  {asset.valueStack.oto.bullets.length > 0 && (
                    <ul className="text-sm text-slate-400 space-y-1 pl-1">
                      {asset.valueStack.oto.bullets.map((b, i) => (
                        <li key={i} className="flex gap-2"><span className="text-emerald-400">✓</span>{b}</li>
                      ))}
                    </ul>
                  )}
                  <div className="flex justify-between text-sm pt-1">
                    <span className="text-slate-300 font-semibold">Price: {asset.valueStack.oto.price}</span>
                    <span className="text-slate-500 line-through">{asset.valueStack.oto.originalPrice}</span>
                  </div>
                </div>
              </div>

              {/* Workbook Section */}
              <div className="bg-slate-950/50 p-4 rounded-lg border border-blue-500/20">
                <div className="flex items-center gap-2 mb-3 text-blue-400">
                  <BookOpen size={20} />
                  <h3 className="font-bold">Workbook</h3>
                  <span className="ml-auto text-xs text-emerald-400">{asset.valueStack.workbook.value}</span>
                </div>
                <div className="space-y-2">
                  <input
                    className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white text-sm"
                    value={asset.valueStack.workbook.title}
                    onChange={(e) => updateValueStack({ workbook: { ...asset.valueStack.workbook, title: e.target.value } })}
                  />
                  <p className="text-sm text-slate-400">{asset.valueStack.workbook.description}</p>
                  {asset.valueStack.workbook.sections.length > 0 && (
                    <ul className="text-xs text-slate-500 space-y-1 pl-1">
                      {asset.valueStack.workbook.sections.map((s, i) => (
                        <li key={i} className="flex gap-2"><span className="text-blue-400">▪</span>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Bonuses */}
              <div className="bg-slate-950/50 p-4 rounded-lg border border-purple-500/20">
                <div className="flex items-center gap-2 mb-3 text-purple-400">
                  <Gift size={20} />
                  <h3 className="font-bold">Bonuses ({asset.valueStack.bonuses.length})</h3>
                </div>
                <div className="space-y-3">
                  {asset.valueStack.bonuses.map((bonus, i) => (
                    <div key={i} className="border border-slate-800 rounded-lg p-3">
                      <div className="flex justify-between gap-2">
                        <p className="text-sm font-medium text-white">{bonus.title}</p>
                        <span className="text-xs text-emerald-400 shrink-0">{bonus.value}</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{bonus.description}</p>
                    </div>
                  ))}
                  {asset.valueStack.bonuses.length === 0 && (
                    <p className="text-sm text-slate-500">No bonuses were generated for this asset.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ------------------------------ SALES KIT TAB ------------------------------ */}
          {activeTab === 'sales' && (
            <div className="flex-1 overflow-y-auto space-y-6 pr-2">
              {!asset.salesAssets ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <Megaphone size={40} className="text-indigo-400 mb-4" />
                  <h3 className="text-xl font-bold text-white mb-2">No launch kit yet</h3>
                  <p className="text-slate-400 text-sm max-w-md mb-6">
                    Generate the sales page, 5-email launch sequence, social posts, and 3-tier pricing ladder for this product.
                  </p>
                  <Button onClick={handleGenerateSalesKit} isLoading={isGeneratingSales}>
                    <Sparkles size={16} className="mr-2" /> Generate Sales & Launch Kit
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={handleGenerateSalesKit} isLoading={isGeneratingSales}>
                      <RefreshCw size={14} className="mr-1.5" /> Regenerate
                    </Button>
                    <Button size="sm" onClick={() => exportLaunchKit(asset)}>
                      <Download size={14} className="mr-1.5" /> Download Kit (.md)
                    </Button>
                  </div>

                  {/* Pricing ladder */}
                  <div>
                    <div className="flex items-center gap-2 mb-3 text-indigo-300">
                      <Layers size={18} />
                      <h3 className="font-bold">Pricing Ladder (Upsell Path)</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {asset.salesAssets.pricingTiers.map((tier, i) => (
                        <div key={i} className={`p-4 rounded-lg border ${tier.highlighted ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40' : 'border-slate-800 bg-slate-950/50'}`}>
                          {tier.highlighted && <p className="text-[10px] font-bold text-indigo-300 uppercase tracking-widest mb-1">Most Popular</p>}
                          <p className="font-bold text-white">{tier.name}</p>
                          <p className="text-2xl font-bold text-emerald-400 my-1">{tier.price}</p>
                          <p className="text-xs text-slate-400 mb-3">{tier.tagline}</p>
                          <ul className="text-xs text-slate-300 space-y-1">
                            {tier.includes.map((inc, j) => (
                              <li key={j} className="flex gap-1.5"><span className="text-emerald-400 shrink-0">✓</span>{inc}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sales page */}
                  <div className="bg-slate-950/50 rounded-lg border border-slate-800">
                    <div className="flex items-center justify-between p-4 border-b border-slate-800">
                      <div className="flex items-center gap-2 text-indigo-300">
                        <Megaphone size={18} />
                        <h3 className="font-bold">Sales Page Copy</h3>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => copyText(asset.salesAssets!.salesPage, 'Sales page')}>
                        <Copy size={14} className="mr-1.5" /> Copy
                      </Button>
                    </div>
                    <div className="p-6 max-h-96 overflow-y-auto">
                      <Markdown content={asset.salesAssets.salesPage} />
                    </div>
                  </div>

                  {/* Emails */}
                  <div>
                    <div className="flex items-center gap-2 mb-3 text-indigo-300">
                      <Mail size={18} />
                      <h3 className="font-bold">Launch Email Sequence</h3>
                    </div>
                    <div className="space-y-3">
                      {asset.salesAssets.emails.map((email, i) => (
                        <details key={i} className="bg-slate-950/50 rounded-lg border border-slate-800 group">
                          <summary className="flex items-center justify-between p-3 cursor-pointer list-none">
                            <div>
                              <p className="text-xs text-indigo-400 font-medium">{email.day}</p>
                              <p className="text-sm text-white font-medium">{email.subject}</p>
                            </div>
                            <Button variant="ghost" size="sm" onClick={(e) => { e.preventDefault(); copyText(`Subject: ${email.subject}\n\n${email.body}`, `Email ${i + 1}`); }}>
                              <Copy size={14} />
                            </Button>
                          </summary>
                          <p className="px-3 pb-3 text-sm text-slate-400 whitespace-pre-wrap">{email.body}</p>
                        </details>
                      ))}
                    </div>
                  </div>

                  {/* Social posts */}
                  <div>
                    <div className="flex items-center gap-2 mb-3 text-indigo-300">
                      <Share2 size={18} />
                      <h3 className="font-bold">Social Posts</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {asset.salesAssets.socialPosts.map((post, i) => (
                        <div key={i} className="bg-slate-950/50 rounded-lg border border-slate-800 p-3 flex flex-col">
                          <p className="text-xs text-slate-400 whitespace-pre-wrap flex-1">{post}</p>
                          <button onClick={() => copyText(post, `Post ${i + 1}`)} className="text-indigo-400 hover:text-indigo-300 text-xs mt-3 self-end flex items-center gap-1">
                            <Copy size={12} /> Copy
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Right: Preview & Media */}
      <div className="w-full lg:w-2/5 flex flex-col gap-4 overflow-y-auto">
        {/* Cover Image Editor */}
        <Card title="Cover Asset" className="shrink-0">
          <div className="relative group rounded-lg overflow-hidden border border-slate-700 bg-slate-950 aspect-[3/4] max-h-80 mx-auto">
            {asset.coverImageBase64 ? (
              <img src={asset.coverImageBase64} alt="Cover" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-slate-600 gap-3 p-4 text-center">
                <p className="text-sm">Cover generation didn't finish.</p>
                <Button size="sm" variant="secondary" onClick={handleRegenerateCover} isLoading={isEditingImage}>
                  <RefreshCw size={14} className="mr-1" /> Generate Cover
                </Button>
              </div>
            )}

            {/* Overlay Controls */}
            {asset.coverImageBase64 && (
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-6 gap-3">
                <div className="w-full">
                  <label className="text-xs text-slate-400 mb-1 block">Magic Edit</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. Make the palette warmer..."
                      className="flex-1 bg-slate-800 border border-slate-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none"
                      value={imagePrompt}
                      onChange={(e) => setImagePrompt(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleEditImage()}
                    />
                    <Button size="sm" onClick={handleEditImage} isLoading={isEditingImage}>
                      <Sparkles size={14} />
                    </Button>
                  </div>
                </div>

                <div className="w-full mt-2 pt-2 border-t border-slate-700">
                  <label className="text-xs text-slate-400 mb-1 block">Re-Generate (Imagen 4)</label>
                  <div className="flex gap-2 items-center justify-between">
                    <select
                      value={aspectRatio}
                      onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                      className="bg-slate-800 text-xs text-white border border-slate-700 rounded p-1"
                    >
                      <option value="1:1">1:1 Square</option>
                      <option value="3:4">3:4 Portrait</option>
                      <option value="16:9">16:9 Landscape</option>
                    </select>
                    <Button size="sm" variant="secondary" onClick={handleRegenerateCover} isLoading={isEditingImage}>
                      <RefreshCw size={14} className="mr-1" /> New
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* Offer summary */}
        <Card title="Offer Snapshot">
          <div className="space-y-2 text-sm">
            <p className="text-slate-400"><span className="text-slate-200 font-medium">Audience:</span> {asset.targetAudience}</p>
            <p className="text-slate-400"><span className="text-slate-200 font-medium">Promise:</span> {asset.dreamOutcome}</p>
          </div>
        </Card>

        {/* Bonuses Preview List */}
        <Card title="Included Bonuses">
          <div className="space-y-3">
            {asset.valueStack.bonuses.length === 0 && (
              <p className="text-sm text-slate-500">No bonuses generated.</p>
            )}
            {asset.valueStack.bonuses.map((bonus, i) => (
              <div key={i} className="flex items-start gap-3 p-2 rounded bg-slate-800/30 border border-slate-800">
                <div className="bg-indigo-500/20 p-1.5 rounded text-indigo-400">
                  <Gift size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{bonus.title}</p>
                  <p className="text-xs text-slate-400">{bonus.description.length > 80 ? `${bonus.description.substring(0, 80)}…` : bonus.description}</p>
                  <p className="text-xs text-emerald-400 mt-1">Value: {bonus.value}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
