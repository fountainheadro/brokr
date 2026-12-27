import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, FileText, Building2, User, Link as LinkIcon, Loader2 } from "lucide-react";
import { documentService, DocumentType } from "../services/documentService";
import toast from "react-hot-toast";

interface AddDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPropertyId?: string;
}

const DOCUMENT_TYPES: DocumentType[] = [
  "Contract",
  "Act Proprietate",
  "Cadastru & Intabulare",
  "Releveu",
  "Certificat Energetic",
  "Carte Identitate",
  "Procură",
  "Acord GDPR",
  "Proces Verbal",
  "Altele"
];

export const AddDocumentModal: React.FC<AddDocumentModalProps> = ({
  isOpen,
  onClose,
  defaultPropertyId = ""
}) => {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<DocumentType>("Contract");
  const [propertyId, setPropertyId] = useState(defaultPropertyId);
  const [clientId, setClientId] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Titlul documentului este obligatoriu.");
      return;
    }

    setLoading(true);
    try {
      await documentService.addDocument({
        title: title.trim(),
        type,
        propertyId: propertyId.trim() || undefined,
        clientId: clientId.trim() || undefined,
        fileUrl: fileUrl.trim() || undefined,
        notes: notes.trim() || undefined
      });

      toast.success("Documentul a fost înregistrat cu succes!");
      setTitle("");
      setType("Contract");
      setPropertyId("");
      setClientId("");
      setFileUrl("");
      setNotes("");
      onClose();
    } catch (error) {
      console.error(error);
      toast.error("Eroare la adăugarea documentului.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[350] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/50">
            <div className="flex items-center gap-3">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-gold/10 border border-brand-gold/20 flex items-center justify-center text-brand-gold">
                <FileText size={18} />
              </div>
              <div>
                <h3 className="font-title text-[14px] sm:text-sm font-semibold text-gray-900">Adaugă Document Nou</h3>
                <p className="text-[13px] sm:text-[11px] text-gray-500">Generare automată ID document (#D01, #D1029...)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-5 text-[13px] sm:text-xs">
            <fieldset disabled={loading} className="border-0 p-0 m-0 min-w-0 space-y-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-1">
                Titlu document *
              </label>
              <input
                type="text"
                required
                placeholder="ex. Contract Închiriere Teclu #P12"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  Tip document
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as DocumentType)}
                  className="w-full h-[44px] sm:h-8 px-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white cursor-pointer"
                >
                  {DOCUMENT_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  ID Proprietate asociată
                </label>
                <div className="relative">
                  <Building2 size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="ex. P12 sau L5"
                    value={propertyId}
                    onChange={(e) => setPropertyId(e.target.value)}
                    className="w-full h-[44px] sm:h-8 pl-8 pr-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white font-sans tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  ID / Nume Client
                </label>
                <div className="relative">
                  <User size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="ex. C4 sau Popescu"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="w-full h-[44px] sm:h-8 pl-8 pr-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  Link / URL Document
                </label>
                <div className="relative">
                  <LinkIcon size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="url"
                    placeholder="https://..."
                    value={fileUrl}
                    onChange={(e) => setFileUrl(e.target.value)}
                    className="w-full h-[44px] sm:h-8 pl-8 pr-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-gray-700 font-semibold mb-1">
                Notițe / Detalii
              </label>
              <textarea
                rows={2}
                placeholder="Observații, valabilitate, semnatari..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white resize-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="h-[44px] sm:h-8 px-3 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="submit"
                disabled={loading}
                className="h-[44px] sm:h-8 px-4 bg-brand-navy hover:bg-brand-navy-hover text-white font-medium rounded-md transition-colors shadow-xs disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Se salvează...</span>
                  </>
                ) : (
                  <span>Creează Document (#D...)</span>
                )}
              </button>
            </div>
            </fieldset>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
