import React, { useEffect, useState } from 'react';
import { StoredAsset } from '../types';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { loadLibrary, deleteFromLibrary } from '../services/storage';
import { BookOpen, Trash2, Layers, DollarSign, FileText, PlusCircle } from 'lucide-react';

interface LibraryProps {
  onOpen: (asset: StoredAsset) => void;
  onNew: () => void;
}

const countWords = (asset: StoredAsset) =>
  asset.chapters.reduce((sum, c) => sum + c.content.split(/\s+/).filter(Boolean).length, 0);

export const Library: React.FC<LibraryProps> = ({ onOpen, onNew }) => {
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    setAssets(loadLibrary());
  }, []);

  const handleDelete = (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      window.setTimeout(() => setConfirmDelete(current => (current === id ? null : current)), 3000);
      return;
    }
    setAssets(deleteFromLibrary(id));
    setConfirmDelete(null);
  };

  const totalWords = assets.reduce((sum, a) => sum + countWords(a), 0);
  const totalStackValue = assets.reduce((sum, a) => {
    const value = parseFloat((a.valueStack?.totalValue || '').replace(/[^0-9.]/g, ''));
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

  return (
    <div className="max-w-6xl mx-auto p-8 space-y-8">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Asset Library</h1>
          <p className="text-slate-400 text-sm mt-1">Every product you generate is saved here, ready to edit and export.</p>
        </div>
        <Button onClick={onNew}>
          <PlusCircle size={16} className="mr-2" /> New Asset
        </Button>
      </div>

      {/* Real stats derived from the library */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="border-l-4 border-l-indigo-500">
          <div className="flex items-center gap-2 text-slate-400 text-sm mb-2"><Layers size={14} /> Products Created</div>
          <p className="text-4xl font-bold text-white">{assets.length}</p>
        </Card>
        <Card className="border-l-4 border-l-cyan-500">
          <div className="flex items-center gap-2 text-slate-400 text-sm mb-2"><FileText size={14} /> Words Written</div>
          <p className="text-4xl font-bold text-white">{totalWords.toLocaleString()}</p>
        </Card>
        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-center gap-2 text-slate-400 text-sm mb-2"><DollarSign size={14} /> Combined Stack Value</div>
          <p className="text-4xl font-bold text-white">${Math.round(totalStackValue).toLocaleString()}</p>
        </Card>
      </div>

      {assets.length === 0 ? (
        <Card className="text-center py-16">
          <BookOpen size={40} className="text-slate-600 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-white mb-2">Nothing here yet</h3>
          <p className="text-slate-400 text-sm max-w-md mx-auto mb-6">
            Generate your first asset and it will be saved here automatically — cover, chapters, value stack, and launch kit included.
          </p>
          <Button onClick={onNew}>
            <PlusCircle size={16} className="mr-2" /> Start Your First Sprint
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {assets.map(asset => (
            <div key={asset.id} className="group bg-slate-900/50 border border-slate-800 rounded-xl overflow-hidden hover:border-indigo-500/50 transition-colors flex flex-col">
              <button onClick={() => onOpen(asset)} className="block w-full text-left">
                <div className="aspect-[3/2] bg-slate-950 overflow-hidden">
                  {asset.coverImageBase64 ? (
                    <img src={asset.coverImageBase64} alt={asset.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-700">
                      <BookOpen size={32} />
                    </div>
                  )}
                </div>
              </button>
              <div className="p-4 flex-1 flex flex-col">
                <p className="text-xs text-indigo-400 uppercase tracking-wider mb-1">{asset.keyword}</p>
                <button onClick={() => onOpen(asset)} className="text-left">
                  <h3 className="font-bold text-white leading-snug hover:text-indigo-300 transition-colors">{asset.title}</h3>
                </button>
                <p className="text-xs text-slate-500 mt-2 flex-1">
                  {asset.chapters.length} chapters · {countWords(asset).toLocaleString()} words
                  {asset.salesAssets ? ' · launch kit ✓' : ''}
                </p>
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-800">
                  <span className="text-xs text-slate-500">{new Date(asset.createdAt).toLocaleDateString()}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => onOpen(asset)}>Open</Button>
                    <Button
                      size="sm"
                      variant={confirmDelete === asset.id ? 'danger' : 'ghost'}
                      onClick={() => handleDelete(asset.id)}
                      title={confirmDelete === asset.id ? 'Click again to confirm' : 'Delete'}
                    >
                      <Trash2 size={14} />{confirmDelete === asset.id && <span className="ml-1.5">Sure?</span>}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
