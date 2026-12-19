import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  Save,
  X,
  Plus,
  Trash2,
  SlidersHorizontal,
  GripVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Upload,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Bookmark,
  Check,
  LayoutGrid,
  FileText,
  Quote,
  Layers,
  HelpCircle,
  FileDown,
  Link as LinkIcon,
  Maximize2,
  List,
  Columns,
  ArrowDownToLine
} from 'lucide-react';
import {
  Entity,
  Relation,
  TagDef,
  CategoryDefinition,
  EntitySection,
  EntityField,
  FieldType,
  FieldVisibility,
  TextAlignment,
  EntityStatus,
  EntityInfoboxConfig
} from '../types/codex';
import { renderWikiText } from '../utils/wikiLinks';
import { resolveInfoboxConfig, getAllSectionFields } from '../utils/infoboxHelper';
import { generateObsidianMarkdown, downloadMarkdownFile } from '../utils/markdownExport';
import { InfoboxConfigModal } from './InfoboxConfigModal';
import { WikiLinkPickerModal } from './WikiLinkPickerModal';
import { WikilinkTextarea } from './WikilinkTextarea';
import { EntityExportMenu } from './EntityExportMenu';
import { ModalPortal } from './ModalPortal';

interface WikipediaInlineEditorProps {
  entity: Entity;
  allEntities: Entity[];
  relations: Relation[];
  tagDefs?: TagDef[];
  categories?: CategoryDefinition[];
  onSave: (updatedEntity: Entity) => void;
  onCancel: () => void;
  onSwitchToFichaEditor?: () => void;
  onNavigateToEntity?: (entityId: string) => void;
}

export const WikipediaInlineEditor: React.FC<WikipediaInlineEditorProps> = ({
  entity: initialEntity,
  allEntities,
  relations,
  tagDefs = [],
  categories = [],
  onSave,
  onCancel,
  onSwitchToFichaEditor,
  onNavigateToEntity
}) => {
  // Local working state of the entity
  const [entity, setEntity] = useState<Entity>(() => JSON.parse(JSON.stringify(initialEntity)));
  const [isSaving, setIsSaving] = useState(false);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const [tocCollapsed, setTocCollapsed] = useState(false);

  // Infobox customization modal state
  const [infoboxModalOpen, setInfoboxModalOpen] = useState(false);

  // Link picker modal state
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);

  // Layout refs and positions for Wikipedia flow expansion
  const infoboxRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [sectionsBelowInfobox, setSectionsBelowInfobox] = useState<Record<string, boolean>>({});
  const [fieldsBelowInfobox, setFieldsBelowInfobox] = useState<Record<string, boolean>>({});
  const [clearedSections, setClearedSections] = useState<Record<string, boolean>>({});

  // Collapsible sections state
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  // Active image index for Infobox gallery
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  // Active field being edited / focused
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);

  // Drag state for sections
  const [draggedSectionIndex, setDraggedSectionIndex] = useState<number | null>(null);
  const [dragOverSectionIndex, setDragOverSectionIndex] = useState<number | null>(null);

  // Drag state for fields within a section
  const [draggedField, setDraggedField] = useState<{ sectionId: string; index: number } | null>(null);
  const [dragOverField, setDragOverField] = useState<{ sectionId: string; index: number } | null>(null);

  // Delete confirmations
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null);
  const [confirmDeleteFieldId, setConfirmDeleteFieldId] = useState<string | null>(null);

  // New section popover / modal state
  const [newSectionModalOpen, setNewSectionModalOpen] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');

  // Quick field adder menu per section
  const [openAddFieldMenuSecId, setOpenAddFieldMenuSecId] = useState<string | null>(null);

  // Quick field insertion menu between fields or at end
  const [openInsertMenuKey, setOpenInsertMenuKey] = useState<string | null>(null);

  // Global safety listener for drag states
  useEffect(() => {
    const handleGlobalDragEnd = () => {
      setDraggedSectionIndex(null);
      setDragOverSectionIndex(null);
      setDraggedField(null);
      setDragOverField(null);
    };
    window.addEventListener('dragend', handleGlobalDragEnd);
    window.addEventListener('mouseup', handleGlobalDragEnd);
    return () => {
      window.removeEventListener('dragend', handleGlobalDragEnd);
      window.removeEventListener('mouseup', handleGlobalDragEnd);
    };
  }, []);

  // Keyboard shortcut: Ctrl+S / Cmd+S to save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [entity]);

  // Infobox resolution
  const activeInfoboxConfig = resolveInfoboxConfig(entity);
  const allSectionFields = getAllSectionFields(entity);
  const fieldLookup = new Map<string, { label: string; value: any; type?: string; align?: TextAlignment }>();
  allSectionFields.forEach((f) => {
    fieldLookup.set(`${f.sectionId}_${f.fieldId}`, { label: f.label, value: f.value, type: f.type, align: f.align });
    fieldLookup.set(f.fieldId, { label: f.label, value: f.value, type: f.type, align: f.align });
  });

  // Tag colors
  const tagColorMap = useMemo(() => {
    const map = new Map<string, string>();
    tagDefs.forEach((t) => map.set(t.name.toLowerCase().trim(), t.color));
    return map;
  }, [tagDefs]);

  // Entity map
  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    allEntities.forEach((e) => map.set(e.id, e));
    return map;
  }, [allEntities]);

  // Save handler
  const handleSave = () => {
    setIsSaving(true);
    onSave(entity);
    setIsSaving(false);
    setShowSavedFeedback(true);
    setTimeout(() => setShowSavedFeedback(false), 2400);
  };

  // Section handlers
  const handleAddSection = (title?: string) => {
    const secTitle = (title || newSectionTitle || '').trim() || 'Nova Seção';
    const newSec: EntitySection = {
      id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: secTitle,
      order: entity.sections.length + 1,
      fields: []
    };
    setEntity((prev) => ({
      ...prev,
      sections: [...prev.sections, newSec]
    }));
    setNewSectionTitle('');
    setNewSectionModalOpen(false);
  };

  const handleDeleteSection = (secId: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== secId)
    }));
    setConfirmDeleteSectionId(null);
  };

  const handleMoveSection = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= entity.sections.length) return;
    const next = [...entity.sections];
    const temp = next[index];
    next[index] = next[targetIdx];
    next[targetIdx] = temp;
    setEntity((prev) => ({
      ...prev,
      sections: next.map((s, i) => ({ ...s, order: i + 1 }))
    }));
  };

  const handleDropSection = (targetIndex: number) => {
    if (draggedSectionIndex === null || draggedSectionIndex === targetIndex) {
      setDraggedSectionIndex(null);
      setDragOverSectionIndex(null);
      return;
    }
    const next = [...entity.sections];
    const [moved] = next.splice(draggedSectionIndex, 1);
    next.splice(targetIndex, 0, moved);
    setEntity((prev) => ({
      ...prev,
      sections: next.map((s, i) => ({ ...s, order: i + 1 }))
    }));
    setDraggedSectionIndex(null);
    setDragOverSectionIndex(null);
  };

  // Section layout toggle handler (alternates between alongside infobox and below infobox)
  const handleToggleSectionLayout = (sectionId: string) => {
    setEntity((prev) => {
      const sec = prev.sections.find((s) => s.id === sectionId);
      if (!sec) return prev;
      const currentIsBelow =
        sec.layout === 'below'
          ? true
          : sec.layout === 'side'
          ? false
          : (clearedSections[sectionId] !== undefined
              ? clearedSections[sectionId]
              : Boolean(sectionsBelowInfobox[sectionId]));

      const nextLayout: 'side' | 'below' = currentIsBelow ? 'side' : 'below';

      return {
        ...prev,
        sections: prev.sections.map((s) =>
          s.id === sectionId ? { ...s, layout: nextLayout } : s
        )
      };
    });

    setClearedSections((prev) => {
      const sec = entity.sections.find((s) => s.id === sectionId);
      const currentIsBelow =
        sec?.layout === 'below'
          ? true
          : sec?.layout === 'side'
          ? false
          : (prev[sectionId] !== undefined
              ? prev[sectionId]
              : Boolean(sectionsBelowInfobox[sectionId]));
      return {
        ...prev,
        [sectionId]: !currentIsBelow
      };
    });
  };

  // Field handlers
  const handleAddField = (
    secId: string,
    type: FieldType = 'textarea',
    defaultLabel = '',
    insertIndex?: number
  ) => {
    const fieldId = `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let initialValue: any = '';
    if (type === 'image') {
      initialValue = { url: '', caption: '', captionAlign: 'left' };
    } else if (type === 'list') {
      initialValue = [];
    }

    const newField: EntityField = {
      id: fieldId,
      label: defaultLabel,
      type,
      value: initialValue,
      order: 0,
      visible: true,
      secrecy: 'publico',
      align: 'left'
    };

    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== secId) return sec;
        const nextFields = [...sec.fields];
        if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= nextFields.length) {
          nextFields.splice(insertIndex, 0, newField);
        } else {
          nextFields.push(newField);
        }
        return {
          ...sec,
          fields: nextFields
        };
      })
    }));
    setOpenAddFieldMenuSecId(null);
    setOpenInsertMenuKey(null);
    setActiveFieldKey(`${secId}_${fieldId}`);
  };

  const handleUpdateFieldValue = (sectionId: string, fieldId: string, val: any) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => (f.id === fieldId ? { ...f, value: val } : f))
        };
      })
    }));
  };

  const handleUpdateFieldLabel = (sectionId: string, fieldId: string, label: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => (f.id === fieldId ? { ...f, label } : f))
        };
      })
    }));
  };

  const handleUpdateFieldAlign = (sectionId: string, fieldId: string, align: TextAlignment) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => (f.id === fieldId ? { ...f, align } : f))
        };
      })
    }));
  };

  const handleToggleFieldVisibility = (sectionId: string, fieldId: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => (f.id === fieldId ? { ...f, visible: !f.visible } : f))
        };
      })
    }));
  };

  const handleToggleFieldSecrecy = (sectionId: string, fieldId: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) =>
            f.id === fieldId ? { ...f, secrecy: f.secrecy === 'autor' ? 'publico' : 'autor' } : f
          )
        };
      })
    }));
  };

  const handleDeleteField = (sectionId: string, fieldId: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.filter((f) => f.id !== fieldId)
        };
      })
    }));
    setConfirmDeleteFieldId(null);
  };

  const handleMoveField = (sectionId: string, fieldIndex: number, direction: 'up' | 'down') => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const targetIdx = direction === 'up' ? fieldIndex - 1 : fieldIndex + 1;
        if (targetIdx < 0 || targetIdx >= sec.fields.length) return sec;
        const nextFields = [...sec.fields];
        const temp = nextFields[fieldIndex];
        nextFields[fieldIndex] = nextFields[targetIdx];
        nextFields[targetIdx] = temp;
        return { ...sec, fields: nextFields };
      })
    }));
  };

  const handleDropField = (targetSecId: string, targetIndex: number) => {
    if (!draggedField) return;
    const { sectionId: srcSecId, index: srcIndex } = draggedField;

    setEntity((prev) => {
      // Reordering within the same section
      if (srcSecId === targetSecId) {
        if (srcIndex === targetIndex) return prev;
        return {
          ...prev,
          sections: prev.sections.map((sec) => {
            if (sec.id !== targetSecId) return sec;
            const nextFields = [...sec.fields];
            const [moved] = nextFields.splice(srcIndex, 1);
            nextFields.splice(targetIndex, 0, moved);
            return { ...sec, fields: nextFields };
          })
        };
      }

      // Moving field across different sections
      const srcSec = prev.sections.find((s) => s.id === srcSecId);
      const fieldToMove = srcSec?.fields[srcIndex];
      if (!fieldToMove) return prev;

      return {
        ...prev,
        sections: prev.sections.map((sec) => {
          if (sec.id === srcSecId) {
            return {
              ...sec,
              fields: sec.fields.filter((_, i) => i !== srcIndex)
            };
          }
          if (sec.id === targetSecId) {
            const nextFields = [...sec.fields];
            nextFields.splice(targetIndex, 0, fieldToMove);
            return { ...sec, fields: nextFields };
          }
          return sec;
        })
      };
    });

    setDraggedField(null);
    setDragOverField(null);
  };

  // Gather all infobox images for gallery & carousel
  const allInfoboxImages = useMemo(() => {
    const list: { url: string; caption?: string; isMain?: boolean }[] = [];
    if (entity.image) {
      list.push({ url: entity.image, caption: 'Imagem Principal', isMain: true });
    }
    if (entity.secondaryImage && entity.secondaryImage !== entity.image) {
      list.push({ url: entity.secondaryImage, caption: 'Imagem Secundária' });
    }
    if (entity.images && Array.isArray(entity.images)) {
      entity.images.forEach((imgUrl) => {
        if (imgUrl && !list.some((x) => x.url === imgUrl)) {
          list.push({ url: imgUrl, caption: `Foto ${list.length + 1}` });
        }
      });
    }
    if (entity.gallery && Array.isArray(entity.gallery)) {
      entity.gallery.forEach((g) => {
        if (g.url && !list.some((x) => x.url === g.url)) {
          list.push({ url: g.url, caption: g.caption || `Foto ${list.length + 1}` });
        }
      });
    }
    return list;
  }, [entity.image, entity.secondaryImage, entity.images, entity.gallery]);

  const clampedImageIndex = allInfoboxImages.length > 0 ? Math.min(currentImageIndex, allInfoboxImages.length - 1) : 0;
  const activeDisplayImage = allInfoboxImages[clampedImageIndex];

  // Image upload handler for portrait & gallery
  const handlePortraitImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setEntity((prev) => {
        if (!prev.image) {
          return { ...prev, image: dataUrl };
        }
        const existingImages = prev.images || [];
        return {
          ...prev,
          images: [...existingImages, dataUrl]
        };
      });
      setCurrentImageIndex(allInfoboxImages.length);
    };
    reader.readAsDataURL(file);
  };

  const handleSetAsMainImage = (url: string) => {
    setEntity((prev) => {
      const oldMain = prev.image;
      const filtered = (prev.images || []).filter((u) => u !== url);
      if (oldMain && oldMain !== url && !filtered.includes(oldMain)) {
        filtered.unshift(oldMain);
      }
      return {
        ...prev,
        image: url,
        images: filtered
      };
    });
    setCurrentImageIndex(0);
  };

  const handleRemoveImage = (indexToRemove: number) => {
    const target = allInfoboxImages[indexToRemove];
    if (!target) return;
    setEntity((prev) => {
      if (target.isMain) {
        const nextImages = [...(prev.images || [])];
        const newMain = nextImages.shift();
        return {
          ...prev,
          image: newMain,
          images: nextImages
        };
      } else {
        return {
          ...prev,
          images: (prev.images || []).filter((u) => u !== target.url),
          gallery: (prev.gallery || []).filter((g) => g.url !== target.url)
        };
      }
    });
    setCurrentImageIndex((prev) => Math.max(0, prev - 1));
  };

  // Layout expansion calculation:
  // Detects whether each section or field is below the bottom line of the Infobox.
  // When an element crosses below the infobox line, it automatically expands to 100% full width!
  // When an element is alongside the infobox, it fills the available space ("preenche o buraco") up to the infobox margin.
  useEffect(() => {
    const updatePositions = () => {
      if (!infoboxRef.current) return;
      const infoRect = infoboxRef.current.getBoundingClientRect();
      const infoBottom = infoRect.bottom;

      const nextSecs: Record<string, boolean> = {};
      const nextFields: Record<string, boolean> = {};

      entity.sections.forEach((sec) => {
        if (sec.layout === 'side') {
          nextSecs[sec.id] = false;
        } else if (sec.layout === 'below') {
          nextSecs[sec.id] = true;
        } else {
          const secEl = document.getElementById(`wiki-editor-sec-${sec.id}`);
          if (secEl) {
            const secRect = secEl.getBoundingClientRect();
            if (secRect.top >= infoBottom - 12) {
              nextSecs[sec.id] = true;
            }
          }
        }

        sec.fields.forEach((f) => {
          const fieldEl = document.getElementById(`wiki-editor-field-${sec.id}-${f.id}`);
          if (fieldEl) {
            const fieldRect = fieldEl.getBoundingClientRect();
            if (fieldRect.top >= infoBottom - 12) {
              nextFields[`${sec.id}_${f.id}`] = true;
            }
          }
        });
      });

      setSectionsBelowInfobox(nextSecs);
      setFieldsBelowInfobox(nextFields);
    };

    updatePositions();
    const timer = setTimeout(updatePositions, 100);

    const observer = new ResizeObserver(() => {
      updatePositions();
    });

    if (infoboxRef.current) observer.observe(infoboxRef.current);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener('resize', updatePositions);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', updatePositions);
    };
  }, [entity, allInfoboxImages, collapsedSections, clearedSections]);

  // Image upload handler for field images
  const handleFieldImageUpload = (
    sectionId: string,
    fieldId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      setEntity((prev) => ({
        ...prev,
        sections: prev.sections.map((sec) => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            fields: sec.fields.map((f) => {
              if (f.id !== fieldId) return f;
              const prevObj = typeof f.value === 'object' && f.value !== null ? f.value : { caption: '' };
              return { ...f, value: { ...prevObj, url } };
            })
          };
        })
      }));
    };
    reader.readAsDataURL(file);
  };

  // Helper to render the field type dropdown menu for any insertion point (top, between fields, bottom)
  const renderFieldTypeMenu = (secId: string, insertIndex?: number, align: 'left' | 'right' | 'center' = 'right') => {
    const alignClass =
      align === 'right'
        ? 'right-0'
        : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

    return (
      <div
        className={`absolute top-full mt-1.5 w-60 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl p-1.5 z-40 space-y-0.5 text-xs animate-in fade-in select-none ${alignClass}`}
      >
        <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-bold border-b border-[var(--border-color)]/50 mb-1 flex items-center justify-between">
          <span>{typeof insertIndex === 'number' ? `Inserir no Ponto (${insertIndex + 1})` : 'Novo Conteúdo'}</span>
          <span className="text-[9px] lowercase opacity-60">wikipédia</span>
        </div>
        <button
          type="button"
          onClick={() => handleAddField(secId, 'textarea', '', insertIndex)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-left cursor-pointer transition-colors"
        >
          <FileText size={15} className="text-blue-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-xs">Texto / Parágrafo</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">Prosa enciclopédica fluida</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddField(secId, 'image', 'Ilustração', insertIndex)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-left cursor-pointer transition-colors"
        >
          <ImageIcon size={15} className="text-rose-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-xs">Imagem & Legenda</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">Foto com suporte a alinhamento</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddField(secId, 'text', 'Citação Notável', insertIndex)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-left cursor-pointer transition-colors"
        >
          <Quote size={15} className="text-amber-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-xs">Citação em Destaque</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">Pullquote de fala ou trecho</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddField(secId, 'reference', 'Entidade Relacionada', insertIndex)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-left cursor-pointer transition-colors"
        >
          <ExternalLink size={15} className="text-emerald-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-xs">Referência Cruzada</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">Link direto para outra ficha</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddField(secId, 'list', 'Lista', insertIndex)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] text-left cursor-pointer transition-colors"
        >
          <List size={15} className="text-purple-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-xs">Lista com Marcadores</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">Tópicos e itens pontuados</div>
          </div>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto p-3 sm:p-6">
      {/* WIKIPEDIA VISUAL EDITOR TOOLBAR (Obsidian / Wikipedia VisualEditor Inspired) */}
      <header className="sticky top-0 z-30 codex-header backdrop-blur-md border border-[var(--border-color)] rounded-xl p-3 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center border border-[var(--accent)]/20">
            <BookOpen size={18} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[var(--text-primary)] codex-theme-heading">
                Editor Visual Wikipédia
              </span>
              <span
                className="text-[10px] font-mono px-1.5 py-0.2 rounded font-semibold border"
                style={{
                  backgroundColor: 'var(--semantic-success-bg)',
                  color: 'var(--semantic-success-fg)',
                  borderColor: 'var(--semantic-success-border)',
                }}
              >
                Ao Vivo
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Edite o texto, títulos e arraste seções e campos diretamente no formato enciclopédico.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Obsidian Markdown (.md) Export */}
          <button
            type="button"
            onClick={() => {
              const md = generateObsidianMarkdown(entity, relations);
              downloadMarkdownFile(`${entity.name || 'ficha'}.md`, md);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            title="Exportar esta ficha como arquivo Markdown (.md) compatível com Obsidian"
          >
            <FileDown size={14} className="text-[var(--accent)]" />
            <span className="hidden sm:inline">Exportar .md (Obsidian)</span>
            <span className="sm:hidden">.md</span>
          </button>

          {/* Wiki Links Browser / Helper */}
          <button
            type="button"
            onClick={() => setLinkPickerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Buscar e copiar links wiki [[ ]]"
          >
            <LinkIcon size={14} className="text-[var(--accent)]" />
            <span className="hidden sm:inline">Links [[ ]]</span>
          </button>

          {/* Quick Insert Section */}
          <button
            type="button"
            onClick={() => setNewSectionModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Adicionar nova seção ao artigo"
          >
            <Plus size={14} className="text-[var(--accent)]" />
            <span>+ Seção</span>
          </button>

          {/* Infobox Customizer */}
          <button
            type="button"
            onClick={() => setInfoboxModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Personalizar quais campos e imagem aparecem na Ficha Lateral (Infobox)"
          >
            <SlidersHorizontal size={14} />
            <span className="hidden sm:inline">Infobox</span>
          </button>

          {/* Switch to Card-Based Ficha Editor */}
          {onSwitchToFichaEditor && (
            <button
              type="button"
              onClick={onSwitchToFichaEditor}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
              title="Alternar para o editor em cards de Ficha Técnica"
            >
              <LayoutGrid size={14} />
              <span className="hidden sm:inline">Editor de Ficha</span>
            </button>
          )}

          {/* Consolidated Export Button & Menu */}
          <EntityExportMenu
            entity={entity}
            allEntities={allEntities}
            relations={relations}
            printableElementId="wikipedia-editor-sheet"
          />

          {/* Discard / Cancel */}
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-transparent text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
          >
            <X size={14} />
            <span>Concluir / Voltar</span>
          </button>

          {/* Save Button */}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-4 py-1.5 codex-btn-primary text-xs cursor-pointer active:scale-95"
            title="Salvar alterações (Ctrl+S / Cmd+S)"
          >
            {showSavedFeedback ? (
              <>
                <Check size={14} />
                <span>Salvo!</span>
              </>
            ) : (
              <>
                <Save size={14} />
                <span>{isSaving ? 'Salvando...' : 'Salvar Artigo'}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* ARTICLE SHEET (Exact Wikipedia Layout with Inline Interactive Edits) */}
      <article
        id="wikipedia-editor-sheet"
        className="codex-sheet border rounded-xl p-4 sm:p-10 transition-all relative"
      >
        {/* Wikipedia Subtitle / Meta Bar with Inline Category Selection */}
        <div className="text-[11px] font-sans text-[var(--text-muted)] uppercase tracking-wider mb-2 flex flex-wrap items-center gap-2">
          <span>De Story Codex, a enciclopédia narrativa livre do seu universo</span>
          <span>•</span>
          <div className="inline-flex items-center gap-1">
            <span className="font-semibold text-[var(--accent)]">CATEGORIA:</span>
            <select
              value={entity.type}
              onChange={(e) => setEntity((prev) => ({ ...prev, type: e.target.value }))}
              className="bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--accent)] font-bold text-[11px] uppercase rounded px-2 py-0.5 cursor-pointer focus:outline-none"
            >
              {categories && categories.length > 0 ? (
                categories.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    className="bg-[var(--bg-surface)] text-[var(--text-primary)] font-normal normal-case text-xs"
                  >
                    {c.singularName || c.name || c.id}
                  </option>
                ))
              ) : (
                <>
                  <option value="personagem" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Personagem</option>
                  <option value="lugar" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Lugar</option>
                  <option value="pais" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">País</option>
                  <option value="regiao" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Região</option>
                  <option value="organizacao" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Organização</option>
                  <option value="objeto" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Objeto</option>
                  <option value="evento" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Evento</option>
                  <option value="magia" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Magia</option>
                  <option value="conceito" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Conceito</option>
                  <option value="outro" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Outro</option>
                </>
              )}
            </select>
          </div>
          <span>•</span>
          <div className="inline-flex items-center gap-1">
            <span className="text-[var(--text-muted)]">STATUS:</span>
            <select
              value={entity.status}
              onChange={(e) => setEntity((prev) => ({ ...prev, status: e.target.value as EntityStatus }))}
              className="bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-[10px] uppercase rounded px-1.5 py-0.5 cursor-pointer focus:outline-none"
            >
              <option value="canonico">Canônico</option>
              <option value="rascunho">Rascunho</option>
              <option value="arquivado">Arquivado</option>
              <option value="lendario">Lendário</option>
              <option value="apocrifo">Apócrifo</option>
            </select>
          </div>
        </div>

        {/* Article Title Input (Exact Wikipedia H1 Header) */}
        <div className="border-b border-[var(--border-color)] pb-3 mb-6">
          <div className="relative group">
            <input
              type="text"
              value={entity.name}
              onChange={(e) => setEntity((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Título do Artigo..."
              className="w-full text-3xl sm:text-4xl font-serif font-bold text-[var(--text-primary)] bg-transparent border-b-2 border-transparent hover:border-[var(--border-color)] focus:border-[var(--accent)] focus:outline-none transition-colors px-1 py-0.5"
            />
            <span className="text-[10px] text-[var(--text-muted)] font-sans italic opacity-60 ml-1">
              (Clique para editar o título principal do artigo)
            </span>
          </div>

          {/* Subtitle / Alcunha */}
          <div className="mt-1">
            <input
              type="text"
              value={entity.subtitle || ''}
              onChange={(e) => setEntity((prev) => ({ ...prev, subtitle: e.target.value }))}
              placeholder="Alcunha, epíteto ou subtítulo enciclopédico (opcional)..."
              className="w-full text-sm font-serif italic text-[var(--text-muted)] bg-transparent border-b border-transparent hover:border-[var(--border-color)] focus:border-[var(--accent)] focus:outline-none transition-colors px-1 py-0.5"
            />
          </div>
        </div>

        {/* Main Body with Wikipedia Dynamic Flow Layout:
            The Infobox floats to the right on desktop. The lead paragraph, table of contents,
            and initial sections fill the available space alongside the infobox ("preenchendo o buraco").
            Once content extends below the infobox, subsequent sections and fields expand to 100% full width naturally! */}
        <div ref={containerRef} className="relative flow-root">
          {/* DEDICATED WIKIPEDIA INFOBOX (Floated Right on Desktop with Multi-Image Gallery) */}
          <aside ref={infoboxRef} className="w-full lg:w-80 lg:float-right lg:ml-8 mb-8 clear-right rounded-xl border-2 border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden shadow-xs text-xs z-10 relative">
            {/* Infobox Header */}
            <div className="p-2.5 bg-[var(--border-color)]/40 border-b border-[var(--border-color)] flex items-center justify-between">
              <span className="font-bold font-serif text-sm text-[var(--text-primary)] truncate flex-1 text-center">
                {activeInfoboxConfig.title || entity.name}
              </span>
              <button
                type="button"
                onClick={() => setInfoboxModalOpen(true)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0 ml-1"
                title="Personalizar campos e ordem da Ficha Lateral"
              >
                <SlidersHorizontal size={13} />
              </button>
            </div>

            {/* Infobox Image Carousel & Multi-Image Gallery */}
            <div className="p-3 bg-[var(--bg-surface)] border-b border-[var(--border-color)] text-center space-y-2">
              {allInfoboxImages.length > 0 ? (
                <div className="relative group mx-auto inline-block w-full">
                  <div className="relative overflow-hidden rounded border border-[var(--border-color)] bg-black/5 shadow-xs">
                    <img
                      src={activeDisplayImage?.url || allInfoboxImages[0].url}
                      alt={activeDisplayImage?.caption || entity.name}
                      className="w-full h-auto max-h-64 object-cover mx-auto transition-opacity duration-200"
                    />

                    {/* Navigation Arrows for Multiple Photos */}
                    {allInfoboxImages.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCurrentImageIndex((prev) =>
                              prev > 0 ? prev - 1 : allInfoboxImages.length - 1
                            );
                          }}
                          className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                          title="Foto anterior"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCurrentImageIndex((prev) =>
                              prev < allInfoboxImages.length - 1 ? prev + 1 : 0
                            );
                          }}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                          title="Próxima foto"
                        >
                          <ChevronRight size={16} />
                        </button>

                        {/* Image Counter Badge */}
                        <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] z-10">
                          {clampedImageIndex + 1} / {allInfoboxImages.length}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Caption */}
                  {activeDisplayImage?.caption && (
                    <div className="text-[11px] font-serif italic text-[var(--text-muted)] mt-1.5 px-1">
                      {activeDisplayImage.caption}
                    </div>
                  )}

                  {/* Thumbnail Strip for fast browsing */}
                  {allInfoboxImages.length > 1 && (
                    <div className="flex items-center justify-center gap-1.5 mt-2 overflow-x-auto py-1">
                      {allInfoboxImages.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCurrentImageIndex(idx)}
                          className={`w-9 h-9 rounded overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                            idx === clampedImageIndex
                              ? 'border-[var(--accent)] ring-1 ring-[var(--accent)] scale-105'
                              : 'border-[var(--border-color)] opacity-60 hover:opacity-100'
                          }`}
                          title={`Foto ${idx + 1}`}
                        >
                          <img src={img.url} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Image Controls: Set as Primary, Delete, Upload Additional */}
                  <div className="flex items-center justify-between gap-1 pt-2 border-t border-[var(--border-color)]/60 text-[10px]">
                    {activeDisplayImage && !activeDisplayImage.isMain && (
                      <button
                        type="button"
                        onClick={() => handleSetAsMainImage(activeDisplayImage.url)}
                        className="text-[var(--accent)] hover:underline cursor-pointer font-medium flex items-center gap-1"
                        title="Tornar esta foto o retrato principal da ficha"
                      >
                        <Sparkles size={11} />
                        <span>Tornar Principal</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(clampedImageIndex)}
                      className="text-rose-500 hover:underline cursor-pointer ml-auto flex items-center gap-1"
                      title="Remover esta foto da ficha"
                    >
                      <Trash2 size={11} />
                      <span>Remover foto</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 border border-dashed border-[var(--border-color)] rounded-lg bg-[var(--bg-secondary)] text-center space-y-1">
                  <ImageIcon size={24} className="mx-auto text-[var(--text-muted)] opacity-60" />
                  <p className="text-[11px] text-[var(--text-muted)]">Nenhuma foto carregada</p>
                </div>
              )}

              {/* Upload New Picture / Add More Pictures */}
              <div className="flex items-center justify-center gap-2 pt-1 text-[11px]">
                <label className="text-[var(--accent)] hover:underline cursor-pointer font-semibold inline-flex items-center gap-1">
                  <Upload size={12} />
                  <span>{allInfoboxImages.length > 0 ? '+ Adicionar mais fotos' : 'Carregar retrato'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePortraitImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Infobox Fields Display / Quick access */}
            <div className="divide-y divide-[var(--border-color)]">
              {activeInfoboxConfig.items
                .filter((item) => item.visible && item.type !== 'image')
                .map((item) => {
                  if (item.type === 'subtitle' && entity.subtitle) {
                    return (
                      <div key={item.id} className="px-3 py-1.5 text-center text-[11px] font-serif italic text-[var(--text-muted)] bg-[var(--bg-surface)]">
                        {entity.subtitle}
                      </div>
                    );
                  }

                  if (item.type === 'category') {
                    return (
                      <div key={item.id} className="flex justify-between px-3 py-1.5 text-[11px] gap-2">
                        <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                        <span className="font-medium text-[var(--text-primary)] capitalize">{entity.type}</span>
                      </div>
                    );
                  }

                  if (item.type === 'status') {
                    return (
                      <div key={item.id} className="flex justify-between px-3 py-1.5 text-[11px] gap-2">
                        <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                        <span className="font-medium text-[var(--text-primary)] uppercase">{entity.status}</span>
                      </div>
                    );
                  }

                  if (item.type === 'custom') {
                    return (
                      <div key={item.id} className="flex justify-between px-3 py-1.5 text-[11px] gap-2">
                        <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                        <span className="font-medium text-[var(--text-primary)] text-right">
                          {String(item.customValue || '')}
                        </span>
                      </div>
                    );
                  }

                  if (item.type === 'field') {
                    const key = item.sectionId && item.fieldId ? `${item.sectionId}_${item.fieldId}` : item.fieldId || '';
                    const fieldData = fieldLookup.get(key) || (item.fieldId ? fieldLookup.get(item.fieldId) : undefined);
                    let valDisplay: React.ReactNode = <em className="text-[var(--text-muted)]">vazio</em>;
                    if (fieldData?.value !== undefined && fieldData?.value !== null && fieldData?.value !== '') {
                      const str = typeof fieldData.value === 'string' ? fieldData.value.trim() : '';
                      const targetEntity = allEntities.find((e) => e.id === str);
                      if (targetEntity) {
                        valDisplay = (
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                            <span>{targetEntity.name}</span>
                            <ExternalLink size={9} className="opacity-70" />
                          </span>
                        );
                      } else if (Array.isArray(fieldData.value)) {
                        valDisplay = (
                          <div className="flex flex-wrap justify-end gap-1">
                            {fieldData.value.map((idVal: any, i: number) => {
                              const idStr = typeof idVal === 'string' ? idVal.trim() : String(idVal);
                              const target = allEntities.find((e) => e.id === idStr);
                              return (
                                <span key={i} className="px-1 py-0.2 rounded bg-[var(--accent)]/10 text-[var(--accent)] text-[9px] font-semibold">
                                  {target ? target.name : idStr}
                                </span>
                              );
                            })}
                          </div>
                        );
                      } else {
                        valDisplay = renderWikiText(String(fieldData.value), { allEntities, onNavigateToEntity });
                      }
                    }

                    return (
                      <div key={item.id} className="flex justify-between px-3 py-1.5 text-[11px] gap-2">
                        <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                        <span className="font-medium text-[var(--text-primary)] text-right max-w-[140px] truncate">
                          {valDisplay}
                        </span>
                      </div>
                    );
                  }

                  return null;
                })}
            </div>

            {/* Button to open Infobox Config Modal */}
            <div className="p-2 bg-[var(--bg-surface)] border-t border-[var(--border-color)] text-center">
              <button
                type="button"
                onClick={() => setInfoboxModalOpen(true)}
                className="w-full py-1.5 rounded-lg text-[10px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-colors cursor-pointer flex items-center justify-center gap-1"
              >
                <SlidersHorizontal size={11} />
                <span>Personalizar Itens da Infobox</span>
              </button>
            </div>
          </aside>
            {/* Wikipedia Lead Paragraph (Live Enciclopedic Intro) */}
            <div className="w-full lg:max-w-[calc(100%-22rem)] text-base font-serif leading-relaxed text-[var(--text-primary)] mb-6 p-3 rounded-lg border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-secondary)]/40 transition-colors">
              <strong>{entity.name || 'Esta entidade'}</strong>
              {entity.subtitle ? ` (${entity.subtitle})` : ''} é {['a', 'e', 'i', 'o', 'u'].includes(entity.type.charAt(0)) ? 'uma' : 'um'}{' '}
              <span className="font-semibold text-[var(--accent)]">{entity.type}</span> registrado no universo narrativo.
            </div>

            {/* WIKIPEDIA TABLE OF CONTENTS (Live & Interactive) */}
          <nav className="block sm:inline-block border border-[var(--border-color)] bg-[var(--bg-secondary)] rounded-lg p-3.5 mb-8 text-xs w-full sm:w-auto sm:min-w-[280px] max-w-full sm:max-w-md shadow-2xs">
            <div className="flex items-center justify-between font-bold text-[var(--text-primary)] border-b border-[var(--border-color)] pb-2 mb-2">
              <span className="flex items-center gap-1.5">
                <Bookmark size={14} className="text-[var(--accent)]" />
                <span>Sumário do Artigo</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNewSectionModalOpen(true)}
                  className="text-[10px] text-[var(--accent)] hover:underline font-normal cursor-pointer flex items-center gap-0.5"
                  title="Adicionar nova seção"
                >
                  <Plus size={11} />
                  <span>Nova Seção</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTocCollapsed(!tocCollapsed)}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:underline font-normal cursor-pointer"
                >
                  [{tocCollapsed ? 'mostrar' : 'ocultar'}]
                </button>
              </div>
            </div>

            {!tocCollapsed && (
              <ol className="space-y-1.5 text-[var(--text-secondary)] font-sans">
                {entity.sections.map((sec, idx) => (
                  <li key={sec.id} className="flex items-center justify-between group">
                    <a
                      href={`#wiki-editor-sec-${sec.id}`}
                      className="hover:text-[var(--accent)] hover:underline flex items-baseline gap-1.5 truncate flex-1"
                    >
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">{idx + 1}.</span>
                      <span className="truncate">{sec.title}</span>
                    </a>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] opacity-50 ml-1 shrink-0">
                      ({sec.fields.length} {sec.fields.length === 1 ? 'campo' : 'campos'})
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </nav>

          {/* NUMBERED SECTIONS (Exact Wikipedia Layout with Inline Controls and Drag-and-Drop) */}
          <div className="space-y-10">
            {entity.sections.length === 0 ? (
              <div className="p-8 text-center border-2 border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-secondary)] space-y-3">
                <BookOpen size={32} className="mx-auto text-[var(--text-muted)] opacity-60" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Nenhuma seção neste artigo ainda</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Crie sua primeira seção enciclopédica (ex: "Biografia", "História & Passado", "Poderes & Habilidades", etc.) para estruturar o artigo.
                </p>
                <button
                  type="button"
                  onClick={() => handleAddSection('Identificação Geral')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer shadow-xs"
                >
                  <Plus size={14} />
                  <span>Criar Seção Inicial</span>
                </button>
              </div>
            ) : (
              entity.sections.map((section, secIdx) => {
                const isDragOverSection = dragOverSectionIndex === secIdx;
                const isDraggingSection = draggedSectionIndex === secIdx;
                const isSectionBelow =
                  section.layout === 'below'
                    ? true
                    : section.layout === 'side'
                    ? false
                    : (clearedSections[section.id] !== undefined
                        ? clearedSections[section.id]
                        : (secIdx > 0 && Boolean(sectionsBelowInfobox[section.id])));

                return (
                  <section
                    key={section.id}
                    id={`wiki-editor-sec-${section.id}`}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('application/x-codex-wiki-section')) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverSectionIndex !== secIdx) {
                          setDragOverSectionIndex(secIdx);
                        }
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        if (dragOverSectionIndex === secIdx) {
                          setDragOverSectionIndex(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      const data = e.dataTransfer.getData('application/x-codex-wiki-section');
                      if (data !== '') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropSection(secIdx);
                      }
                    }}
                    className={`scroll-mt-24 transition-all relative rounded-xl ${
                      isSectionBelow ? 'w-full clear-both pt-2' : 'w-full lg:max-w-[calc(100%-22rem)]'
                    } ${
                      isDragOverSection
                        ? 'ring-2 ring-[var(--accent)] bg-[var(--accent)]/5 p-2'
                        : isDraggingSection
                        ? 'opacity-35 border-2 border-dashed border-[var(--accent)]'
                        : ''
                    }`}
                  >
                    {/* Section Header with Distinct Wikipedia Encyclopedic Styling and Controls */}
                    <div className={`flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border-color)] pb-2 ${collapsedSections[section.id] ? 'mb-2' : 'mb-4'} group/secHeader`}>
                      <div className="flex items-center gap-2 flex-1 min-w-0 sm:min-w-[240px]">
                        {/* Section Collapse / Expand Toggle */}
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSections((prev) => ({
                              ...prev,
                              [section.id]: !prev[section.id]
                            }))
                          }
                          className="p-1 -ml-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer shrink-0"
                          title={collapsedSections[section.id] ? 'Expandir seção' : 'Recolher seção'}
                        >
                          <ChevronDown
                            size={16}
                            className={`transition-transform duration-200 ${
                              collapsedSections[section.id] ? '-rotate-90' : ''
                            }`}
                          />
                        </button>

                        {/* Section Drag Handle */}
                        <div
                          draggable={true}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.setData('application/x-codex-wiki-section', String(secIdx));
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedSectionIndex(secIdx);
                          }}
                          onDragEnd={() => {
                            setDraggedSectionIndex(null);
                            setDragOverSectionIndex(null);
                          }}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing rounded hover:bg-[var(--bg-secondary)] transition-colors select-none"
                          title="Arrastar para reordenar esta seção no artigo Wikipédia"
                        >
                          <GripVertical size={16} />
                        </div>

                        {/* Section Hierarchical Badge */}
                        <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)] font-semibold select-none shrink-0">
                          Seção {secIdx + 1}
                        </span>

                        {/* Editable Section Title Input */}
                        <input
                          type="text"
                          value={section.title}
                          onChange={(e) => {
                            const newTitle = e.target.value;
                            setEntity((prev) => ({
                              ...prev,
                              sections: prev.sections.map((s) =>
                                s.id === section.id ? { ...s, title: newTitle } : s
                              )
                            }));
                          }}
                          placeholder="Título da Seção..."
                          className="flex-1 text-xl sm:text-2xl font-serif font-bold text-[var(--text-primary)] bg-transparent border-b border-transparent hover:border-[var(--border-color)] focus:border-[var(--accent)] focus:outline-none transition-colors px-1 py-0.5 min-w-[140px]"
                        />
                      </div>

                      {/* Section Action Controls */}
                      <div className="flex items-center gap-1 select-none">
                        {/* Section Layout Toggle: Alternates between alongside infobox and below infobox */}
                        <button
                          type="button"
                          id={`wiki-editor-layout-toggle-${section.id}`}
                          onClick={() => handleToggleSectionLayout(section.id)}
                          className={`text-xs cursor-pointer flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all select-none mr-1 ${
                            isSectionBelow
                              ? 'border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent)] font-semibold shadow-2xs'
                              : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-color)]'
                          }`}
                          title={
                            isSectionBelow
                              ? 'Posição atual: Abaixo da ficha lateral (100% de largura). Clique para alternar e posicionar ao lado da ficha.'
                              : 'Posição atual: Ao lado da ficha lateral. Clique para alternar e posicionar abaixo da ficha (100% de largura).'
                          }
                        >
                          {isSectionBelow ? (
                            <>
                              <ArrowDownToLine size={12} className="text-[var(--accent)] shrink-0" />
                              <span>Abaixo da ficha (100%)</span>
                            </>
                          ) : (
                            <>
                              <Columns size={12} className="text-[var(--accent)] shrink-0" />
                              <span>Ao lado da ficha</span>
                            </>
                          )}
                        </button>

                        {/* Move Up / Down Buttons */}
                        <button
                          type="button"
                          onClick={() => handleMoveSection(secIdx, 'up')}
                          disabled={secIdx === 0}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Mover seção para cima"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSection(secIdx, 'down')}
                          disabled={secIdx === entity.sections.length - 1}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Mover seção para baixo"
                        >
                          <ArrowDown size={13} />
                        </button>

                        {/* Add Field at Top of Section */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenAddFieldMenuSecId(
                                openAddFieldMenuSecId === section.id ? null : section.id
                              )
                            }
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)]/10 text-[var(--accent)] hover:bg-[var(--accent)]/20 text-xs font-semibold cursor-pointer transition-colors"
                            title="Adicionar novo campo no início desta seção"
                          >
                            <Plus size={12} />
                            <span>Adicionar Campo</span>
                            <ChevronDown size={11} />
                          </button>

                          {/* Quick Add Menu (Top of Section) */}
                          {openAddFieldMenuSecId === section.id &&
                            renderFieldTypeMenu(section.id, 0, 'right')}
                        </div>

                        {/* Delete Section */}
                        {confirmDeleteSectionId === section.id ? (
                          <div className="flex items-center gap-1 bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded text-xs ml-1">
                            <span className="text-red-500 text-[10px]">Excluir seção?</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(section.id)}
                              className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[10px] hover:bg-red-500 cursor-pointer"
                            >
                              Sim
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSectionId(null)}
                              className="px-1.5 py-0.2 rounded text-[var(--text-muted)] text-[10px] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSectionId(section.id)}
                            className="p-1 text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded cursor-pointer ml-1"
                            title="Excluir esta seção"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                                        {/* Section Fields Area (Collapsible, Organic Document Flow, No Left Border) */}
                    {!collapsedSections[section.id] && (
                      <div className="space-y-3">
                        {section.fields.length === 0 ? (
                          <div className="p-4 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/30 text-center space-y-2">
                            <p className="text-xs text-[var(--text-muted)] italic">
                              Esta seção não possui campos de conteúdo ainda.
                            </p>
                            <button
                              type="button"
                              onClick={() => handleAddField(section.id, 'textarea', '')}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                            >
                              <Plus size={12} className="text-[var(--accent)]" />
                              <span>Inserir Primeiro Parágrafo</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {section.fields.map((field, fieldIdx) => {
                              const isFieldActive = activeFieldKey === `${section.id}_${field.id}`;
                              const isOverThisField =
                                dragOverField?.sectionId === section.id && dragOverField?.index === fieldIdx;
                              const isDraggingThisField =
                                draggedField?.sectionId === section.id && draggedField?.index === fieldIdx;
                              const isFieldBelow =
                                isSectionBelow || Boolean(fieldsBelowInfobox[`${section.id}_${field.id}`]);

                              return (
                                <React.Fragment key={field.id}>
                                  <div
                                    id={`wiki-editor-field-${section.id}-${field.id}`}
                                    onDragOver={(e) => {
                                      if (e.dataTransfer.types.includes('application/x-codex-wiki-field')) {
                                        e.preventDefault();
                                        e.dataTransfer.dropEffect = 'move';
                                        if (
                                          dragOverField?.sectionId !== section.id ||
                                          dragOverField?.index !== fieldIdx
                                        ) {
                                          setDragOverField({ sectionId: section.id, index: fieldIdx });
                                        }
                                      }
                                    }}
                                    onDragLeave={(e) => {
                                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                        if (
                                          dragOverField?.sectionId === section.id &&
                                          dragOverField?.index === fieldIdx
                                        ) {
                                          setDragOverField(null);
                                        }
                                      }
                                    }}
                                    onDrop={(e) => {
                                      const raw = e.dataTransfer.getData('application/x-codex-wiki-field');
                                      if (raw !== '') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleDropField(section.id, fieldIdx);
                                      }
                                    }}
                                    className={`group/field relative rounded-lg transition-all px-3 py-2 sm:px-4 sm:py-2.5 ${
                                      isFieldBelow ? 'w-full clear-both lg:w-full lg:max-w-none' : 'w-full'
                                    } ${
                                      isOverThisField
                                        ? 'ring-2 ring-[var(--accent)] bg-[var(--accent)]/5'
                                        : isDraggingThisField
                                        ? 'opacity-30 border border-dashed border-[var(--accent)]'
                                        : isFieldActive
                                        ? 'bg-[var(--bg-surface)] ring-1 ring-[var(--accent)]/30 shadow-2xs'
                                        : 'hover:bg-[var(--bg-secondary)]/25'
                                    }`}
                                  >
                                    {/* FIELD TOOLBAR (Subtle, organic controls bar: appears smoothly on hover or when field is active) */}
                                    <div
                                      className={`flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-dashed border-[var(--border-color)]/60 text-xs transition-opacity duration-150 ${
                                        isFieldActive
                                          ? 'opacity-100'
                                          : 'opacity-0 group-hover/field:opacity-100 focus-within:opacity-100 codex-touch-show'
                                      }`}
                                    >
                                      <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
                                        {/* Field Drag Handle */}
                                        <div
                                          draggable={true}
                                          onDragStart={(e) => {
                                            e.stopPropagation();
                                            e.dataTransfer.setData(
                                              'application/x-codex-wiki-field',
                                              JSON.stringify({ sectionId: section.id, index: fieldIdx })
                                            );
                                            e.dataTransfer.effectAllowed = 'move';
                                            setDraggedField({ sectionId: section.id, index: fieldIdx });
                                          }}
                                          onDragEnd={() => {
                                            setDraggedField(null);
                                            setDragOverField(null);
                                          }}
                                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing rounded hover:bg-[var(--bg-secondary)] transition-colors select-none"
                                          title="Segure e arraste para reordenar este parágrafo no artigo"
                                        >
                                          <GripVertical size={13} />
                                        </div>

                                        {/* Field Label Input (optional nameless for pure encyclopedic prose) */}
                                        <input
                                          type="text"
                                          value={field.label}
                                          onChange={(e) =>
                                            handleUpdateFieldLabel(section.id, field.id, e.target.value)
                                          }
                                          onFocus={() => setActiveFieldKey(`${section.id}_${field.id}`)}
                                          placeholder="Subtítulo / Tópico (opcional)..."
                                          className="text-xs font-serif font-bold text-[var(--text-primary)] bg-transparent border-b border-transparent hover:border-[var(--border-color)] focus:border-[var(--accent)] focus:outline-none transition-colors px-1 py-0.5 flex-1 max-w-xs"
                                        />

                                        {/* Field Type Badge */}
                                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)] shrink-0 select-none">
                                          {field.type}
                                        </span>
                                      </div>

                                      {/* Field Actions: Alignment, Move, Secrecy, Visibility, Delete */}
                                      <div className="flex items-center gap-1 select-none">
                                        {/* Alignment Controls */}
                                        <div className="flex items-center bg-[var(--bg-secondary)] rounded border border-[var(--border-color)] p-0.5">
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateFieldAlign(section.id, field.id, 'left')}
                                            className={`p-1 rounded cursor-pointer transition-colors ${
                                              field.align === 'left' || !field.align
                                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-2xs font-bold'
                                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                            }`}
                                            title="Alinhar à Esquerda"
                                          >
                                            <AlignLeft size={11} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateFieldAlign(section.id, field.id, 'center')}
                                            className={`p-1 rounded cursor-pointer transition-colors ${
                                              field.align === 'center'
                                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-2xs font-bold'
                                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                            }`}
                                            title="Alinhar ao Centro"
                                          >
                                            <AlignCenter size={11} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateFieldAlign(section.id, field.id, 'right')}
                                            className={`p-1 rounded cursor-pointer transition-colors ${
                                              field.align === 'right'
                                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-2xs font-bold'
                                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                            }`}
                                            title="Alinhar à Direita"
                                          >
                                            <AlignRight size={11} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateFieldAlign(section.id, field.id, 'justify')}
                                            className={`p-1 rounded cursor-pointer transition-colors ${
                                              field.align === 'justify'
                                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-2xs font-bold'
                                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                            }`}
                                            title="Justificar Texto"
                                          >
                                            <AlignJustify size={11} />
                                          </button>
                                        </div>

                                        {/* Move Field Up / Down */}
                                        <button
                                          type="button"
                                          onClick={() => handleMoveField(section.id, fieldIdx, 'up')}
                                          disabled={fieldIdx === 0}
                                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer disabled:opacity-30"
                                          title="Mover parágrafo para cima"
                                        >
                                          <ArrowUp size={11} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleMoveField(section.id, fieldIdx, 'down')}
                                          disabled={fieldIdx === section.fields.length - 1}
                                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer disabled:opacity-30"
                                          title="Mover parágrafo para baixo"
                                        >
                                          <ArrowDown size={11} />
                                        </button>

                                        {/* Secrecy Toggle */}
                                        <button
                                          type="button"
                                          onClick={() => handleToggleFieldSecrecy(section.id, field.id)}
                                          className={`p-1 rounded cursor-pointer transition-colors ${
                                            field.secrecy === 'autor'
                                              ? 'text-rose-500 bg-rose-500/10'
                                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                          }`}
                                          title={
                                            field.secrecy === 'autor'
                                              ? 'Visível apenas para o autor'
                                              : 'Conteúdo canônico público'
                                          }
                                        >
                                          {field.secrecy === 'autor' ? <Lock size={12} /> : <Unlock size={12} />}
                                        </button>

                                        {/* Visibility Toggle */}
                                        <button
                                          type="button"
                                          onClick={() => handleToggleFieldVisibility(section.id, field.id)}
                                          className={`p-1 rounded cursor-pointer transition-colors ${
                                            field.visible
                                              ? 'text-[var(--accent)]'
                                              : 'text-[var(--text-muted)] line-through opacity-50'
                                          }`}
                                          title={field.visible ? 'Parágrafo visível' : 'Parágrafo oculto'}
                                        >
                                          {field.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                                        </button>

                                        {/* Delete Field */}
                                        {confirmDeleteFieldId === field.id ? (
                                          <div className="flex items-center gap-1 bg-red-500/10 border border-red-500/30 px-1.5 py-0.2 rounded text-[10px]">
                                            <span className="text-red-500">Excluir?</span>
                                            <button
                                              type="button"
                                              onClick={() => handleDeleteField(section.id, field.id)}
                                              className="px-1 py-0.2 rounded bg-red-600 text-white font-bold cursor-pointer"
                                            >
                                              Sim
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteFieldId(null)}
                                              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                            >
                                              Não
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteFieldId(field.id)}
                                            className="p-1 text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded cursor-pointer"
                                            title="Remover parágrafo"
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Encyclopedic Subheading if label exists and field toolbar is idle */}
                                    {field.label && field.label.trim() && !isFieldActive && (
                                      <h3 className="font-serif font-bold text-sm text-[var(--text-primary)] mb-1 select-none">
                                        {field.label}
                                      </h3>
                                    )}

                                    {/* FIELD CONTENT (Document Prose & Rich Components) */}
                                    <div
                                      className={`text-xs ${
                                        field.align === 'center'
                                          ? 'text-center'
                                          : field.align === 'right'
                                          ? 'text-right'
                                          : field.align === 'justify'
                                          ? 'text-justify'
                                          : 'text-left'
                                      }`}
                                    >
                                      {/* IMAGE FIELD */}
                                      {field.type === 'image' ? (
                                        <div className="space-y-3">
                                          {typeof field.value === 'object' && field.value?.url ? (
                                            <div
                                              className={`inline-block rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden shadow-2xs ${
                                                field.align === 'center'
                                                  ? 'mx-auto'
                                                  : field.align === 'right'
                                                  ? 'ml-auto'
                                                  : 'mr-auto'
                                              }`}
                                            >
                                              <img
                                                src={field.value.url}
                                                alt={field.value.caption || 'Ilustração'}
                                                className="max-h-72 object-contain bg-black/5 mx-auto"
                                              />
                                              <div className="p-2 border-t border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-xs">
                                                <input
                                                  type="text"
                                                  value={field.value.caption || ''}
                                                  onChange={(e) =>
                                                    handleUpdateFieldValue(section.id, field.id, {
                                                      ...field.value,
                                                      caption: e.target.value
                                                    })
                                                  }
                                                  placeholder="Adicionar legenda enciclopédica..."
                                                  className="flex-1 font-serif italic text-xs bg-transparent border-b border-transparent focus:border-[var(--accent)] focus:outline-none px-1"
                                                />
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateFieldValue(section.id, field.id, {
                                                      ...field.value,
                                                      url: ''
                                                    })
                                                  }
                                                  className="p-1 text-[var(--text-muted)] hover:text-red-500 rounded cursor-pointer"
                                                  title="Remover imagem"
                                                >
                                                  <Trash2 size={12} />
                                                </button>
                                              </div>
                                            </div>
                                          ) : (
                                            <div className="p-4 border border-dashed border-[var(--border-color)] rounded-lg bg-[var(--bg-secondary)]/40 text-center space-y-2">
                                              <ImageIcon size={24} className="mx-auto text-[var(--text-muted)]" />
                                              <p className="text-xs text-[var(--text-muted)]">
                                                Insira uma imagem com legenda para enriquecer esta seção
                                              </p>
                                              <div className="flex items-center justify-center gap-2">
                                                <label className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer shadow-xs inline-flex items-center gap-1.5">
                                                  <Upload size={13} />
                                                  <span>Carregar Arquivo</span>
                                                  <input
                                                    type="file"
                                                    accept="image/*"
                                                    onChange={(e) => handleFieldImageUpload(section.id, field.id, e)}
                                                    className="hidden"
                                                  />
                                                </label>
                                                <span className="text-xs text-[var(--text-muted)]">ou</span>
                                                <input
                                                  type="text"
                                                  placeholder="Colar URL de imagem (https://...)"
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      const url = (e.target as HTMLInputElement).value.trim();
                                                      if (url) {
                                                        handleUpdateFieldValue(section.id, field.id, {
                                                          url,
                                                          caption: ''
                                                        });
                                                      }
                                                    }
                                                  }}
                                                  className="px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] w-60 focus:outline-none focus:border-[var(--accent)]"
                                                />
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      ) : field.type === 'reference' ? (
                                        /* REFERENCE FIELD */
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs text-[var(--text-muted)]">Referência:</span>
                                          <select
                                            value={String(field.value || '')}
                                            onChange={(e) =>
                                              handleUpdateFieldValue(section.id, field.id, e.target.value)
                                            }
                                            className="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                                          >
                                            <option value="">Selecione uma entidade do universo...</option>
                                            {allEntities
                                              .filter((e) => e.id !== entity.id)
                                              .map((ent) => (
                                                <option key={ent.id} value={ent.id}>
                                                  {ent.name} ({ent.type})
                                                </option>
                                              ))}
                                          </select>
                                          {field.value && entityMap.get(String(field.value)) && (
                                            <span className="text-xs font-semibold text-[var(--accent)] inline-flex items-center gap-1">
                                              <span>Link ativo para {entityMap.get(String(field.value))?.name}</span>
                                              <ExternalLink size={12} />
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        /* TEXT / TEXTAREA / LIST FIELD (Wikipedia Typography & Autocomplete Wikilinks) */
                                        <div className="relative">
                                          <WikilinkTextarea
                                            value={
                                              typeof field.value === 'string'
                                                ? field.value
                                                : Array.isArray(field.value)
                                                ? field.value.join('\n')
                                                : String(field.value ?? '')
                                            }
                                            onChange={(val) =>
                                              handleUpdateFieldValue(section.id, field.id, val)
                                            }
                                            onFocus={() => setActiveFieldKey(`${section.id}_${field.id}`)}
                                            placeholder={
                                              field.type === 'list'
                                                ? 'Digite cada item da lista em uma linha... Digite [[ para vincular fichas'
                                                : field.type === 'text'
                                                ? '“Escreva uma citação ou fala célebre aqui...”'
                                                : 'Escreva a prosa enciclopédica aqui... Digite [[ para vincular fichas ou # para tags'
                                            }
                                            rows={Math.max(
                                              2,
                                              Math.min(
                                                14,
                                                (typeof field.value === 'string'
                                                  ? field.value
                                                  : Array.isArray(field.value)
                                                  ? field.value.join('\n')
                                                  : String(field.value || '')
                                                ).split('\n').length + 1
                                              )
                                            )}
                                            className="w-full text-[13px] font-sans leading-relaxed text-[var(--text-primary)] bg-transparent border-0 focus:ring-1 focus:ring-[var(--accent)]/40 rounded p-1.5 focus:bg-[var(--bg-surface)] focus:outline-none resize-y transition-all"
                                            allEntities={allEntities}
                                            categories={categories}
                                            tagDefs={tagDefs}
                                          />
                                          {/* Preview of wiki-links on hover/focus if text has brackets */}
                                          {String(field.value || '').includes('[[') && (
                                            <div className="mt-1 pt-1 border-t border-[var(--border-color)]/50 text-[11px] font-sans text-[var(--text-secondary)] italic">
                                              <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase not-italic mr-1.5">
                                                Prévia de Links:
                                              </span>
                                              {renderWikiText(String(field.value || ''), {
                                                allEntities,
                                                onNavigateToEntity
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* INSERTION POINT BETWEEN FIELDS */}
                                  <div className="relative py-0.5 group/insertDivider select-none">
                                    <div className="flex items-center justify-center">
                                      <div className="flex-1 border-t border-dashed border-[var(--border-color)]/25 group-hover/insertDivider:border-[var(--accent)]/40 transition-colors" />
                                      <div className="relative mx-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenInsertMenuKey(
                                              openInsertMenuKey === `between_${section.id}_${fieldIdx}`
                                                ? null
                                                : `between_${section.id}_${fieldIdx}`
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)]/60 hover:border-[var(--accent)]/50 transition-all opacity-0 group-hover/insertDivider:opacity-100 focus:opacity-100 cursor-pointer shadow-2xs"
                                          title="Inserir novo campo ou parágrafo nesta posição"
                                        >
                                          <Plus size={11} />
                                          <span>Inserir campo aqui</span>
                                          <ChevronDown size={10} />
                                        </button>

                                        {openInsertMenuKey === `between_${section.id}_${fieldIdx}` &&
                                          renderFieldTypeMenu(section.id, fieldIdx + 1, 'center')}
                                      </div>
                                      <div className="flex-1 border-t border-dashed border-[var(--border-color)]/25 group-hover/insertDivider:border-[var(--accent)]/40 transition-colors" />
                                    </div>
                                  </div>
                                </React.Fragment>
                              );
                            })}

                            {/* INSERTION POINT AT THE END OF SECTION */}
                            <div className="pt-2 pb-1 relative select-none">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddField(section.id, 'textarea', '', section.fields.length)
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition-all cursor-pointer shadow-2xs"
                                  title="Adicionar novo parágrafo ao final desta seção"
                                >
                                  <Plus size={13} className="text-[var(--accent)]" />
                                  <span>Adicionar Parágrafo ao final da seção</span>
                                </button>

                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenInsertMenuKey(
                                        openInsertMenuKey === `bottom_${section.id}`
                                          ? null
                                          : `bottom_${section.id}`
                                      )
                                    }
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                                    title="Escolher outro tipo de conteúdo para adicionar ao final"
                                  >
                                    <span>Outro tipo</span>
                                    <ChevronDown size={11} />
                                  </button>

                                  {openInsertMenuKey === `bottom_${section.id}` &&
                                    renderFieldTypeMenu(section.id, section.fields.length, 'left')}
                                </div>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}
</section>
                );
              })
            )}

            {/* Bottom: Add New Section Action */}
            <div className="pt-6 border-t border-[var(--border-color)] text-center space-y-2">
              <button
                type="button"
                onClick={() => setNewSectionModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-dashed border-[var(--border-color)] hover:border-[var(--accent)] bg-[var(--bg-secondary)] text-xs font-bold text-[var(--text-primary)] hover:text-[var(--accent)] transition-all cursor-pointer shadow-xs"
              >
                <Plus size={16} />
                <span>Adicionar Nova Seção Enciclopédica</span>
              </button>
            </div>
          </div>
        </div>

        {/* MODAL: BROWSER / SELETOR DE WIKI-LINKS */}
        <WikiLinkPickerModal
          isOpen={linkPickerOpen}
          onClose={() => setLinkPickerOpen(false)}
          allEntities={allEntities}
          currentEntity={entity}
          categories={categories}
          tagDefs={tagDefs}
          onNavigateToEntity={onNavigateToEntity}
          onInsertLink={(wikilink) => {
            if (navigator.clipboard) {
              navigator.clipboard.writeText(wikilink);
            }
          }}
        />
      </article>

      {/* MODAL: NOVA SEÇÃO */}
      {newSectionModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="codex-modal border rounded-xl w-full max-w-md p-5 space-y-4 animate-in fade-in">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2 codex-theme-heading">
                  <Bookmark size={16} className="text-[var(--accent)]" />
                  <span>Nova Seção Enciclopédica</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setNewSectionModalOpen(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-mono uppercase text-[var(--text-muted)] block mb-1">
                    Título da Seção *
                  </label>
                  <input
                    type="text"
                    value={newSectionTitle}
                    onChange={(e) => setNewSectionTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddSection();
                    }}
                    placeholder="Ex: História & Passado, Habilidades, Curiosidades..."
                    autoFocus
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Sugestões Rápidas */}
                <div>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase block mb-1">
                    Sugestões frequentes:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'História & Origem',
                      'Aparência & Presença',
                      'Personalidade & Psicologia',
                      'Habilidades & Capacidades',
                      'Relações & Alianças',
                      'Equipamentos & Artefatos',
                      'Notas & Curiosidades'
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleAddSection(sug)}
                        className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] hover:bg-[var(--accent)]/10 hover:text-[var(--accent)] border border-[var(--border-color)] text-[10px] text-[var(--text-secondary)] cursor-pointer transition-colors"
                      >
                        + {sug}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setNewSectionModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleAddSection()}
                  className="px-4 py-1.5 codex-btn-primary text-xs cursor-pointer"
                >
                  Criar Seção
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL: PERSONALIZAR INFOBOX */}
      <InfoboxConfigModal
        isOpen={infoboxModalOpen}
        onClose={() => setInfoboxModalOpen(false)}
        entity={entity}
        onSave={(newConfig) => {
          setEntity((prev) => ({ ...prev, infoboxConfig: newConfig }));
        }}
      />
    </div>
  );
};
