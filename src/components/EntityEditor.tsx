import React, { useState, useEffect, useMemo } from 'react';
import {
  Save,
  ArrowLeft,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Upload,
  X,
  Lock,
  Eye,
  Settings,
  Image as ImageIcon,
  Tag,
  Check,
  HelpCircle,
  Layers,
  GripVertical,
  Link2,
  Edit3,
  SlidersHorizontal,
  Search,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Star,
  FileDown,
  Folder,
  FolderPlus
} from 'lucide-react';
import { ModalPortal } from './ModalPortal';
import {
  Entity,
  EntitySection,
  EntityField,
  FieldType,
  FieldVisibility,
  EntityStatus,
  EntityCategory,
  TagDef,
  CategoryDefinition,
  EntityInfoboxConfig,
  TextAlignment,
  EntityFolder
} from '../types/codex';
import { InfoboxConfigModal } from './InfoboxConfigModal';
import { WikilinkTextarea } from './WikilinkTextarea';
import { FolderModal } from './FolderModal';
import { generateObsidianMarkdown, downloadMarkdownFile } from '../utils/markdownExport';

interface EntityEditorProps {
  initialEntity: Entity;
  allEntities: Entity[];
  categories?: CategoryDefinition[];
  tagDefs?: TagDef[];
  folders?: EntityFolder[];
  onCreateFolder?: (folderData: { name: string; categoryId: string; description?: string; color?: string }) => void;
  onOpenTagManager?: () => void;
  onSave: (entity: Entity) => void;
  onCancel: () => void;
}

export const EntityEditor: React.FC<EntityEditorProps> = ({
  initialEntity,
  allEntities,
  categories = [],
  tagDefs = [],
  folders = [],
  onCreateFolder,
  onOpenTagManager,
  onSave,
  onCancel
}) => {
  const [entity, setEntity] = useState<Entity>(initialEntity ? JSON.parse(JSON.stringify(initialEntity)) : initialEntity);
  const [isSaving, setIsSaving] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [activeTab, setActiveTab] = useState<'content' | 'layout'>('content');
  const [draggedSectionIndex, setDraggedSectionIndex] = useState<number | null>(null);
  const [dragOverSectionIndex, setDragOverSectionIndex] = useState<number | null>(null);
  const [linkPickerField, setLinkPickerField] = useState<{ secId: string; fieldId: string; targetProp?: 'caption' } | null>(null);
  const [linkPickerFilter, setLinkPickerFilter] = useState('');
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null);
  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);

  // Available folders for current entity category
  const availableFolders = useMemo(() => {
    return (folders || []).filter((f) => f.categoryId === entity.type);
  }, [folders, entity.type]);

  // Global safety listener: ensure section drag states are ALWAYS cleared if drag drops outside or cancels
  useEffect(() => {
    const handleGlobalDragEnd = () => {
      setDraggedSectionIndex(null);
      setDragOverSectionIndex(null);
    };
    window.addEventListener('dragend', handleGlobalDragEnd);
    window.addEventListener('mouseup', handleGlobalDragEnd);
    return () => {
      window.removeEventListener('dragend', handleGlobalDragEnd);
      window.removeEventListener('mouseup', handleGlobalDragEnd);
    };
  }, []);

  // Tag color map
  const tagColorMap = useMemo(() => {
    const map = new Map<string, string>();
    (tagDefs || []).forEach((t) => map.set(t.name.toLowerCase().trim(), t.color));
    return map;
  }, [tagDefs]);

  // Compute all available tags across project definitions and all entities
  const allProjectTags = useMemo(() => {
    const tagMap = new Map<string, { name: string; color: string; count: number }>();

    // 1. Tags from tagDefs
    (tagDefs || []).forEach((t) => {
      const key = t.name.toLowerCase().trim();
      if (key) {
        tagMap.set(key, { name: t.name, color: t.color || '#64748b', count: 0 });
      }
    });

    // 2. Tags from all entities in the project
    (allEntities || []).forEach((e) => {
      (e.tags || []).forEach((tag) => {
        const key = tag.toLowerCase().trim();
        if (key) {
          const existing = tagMap.get(key);
          if (existing) {
            existing.count++;
          } else {
            tagMap.set(key, {
              name: tag,
              color: tagColorMap.get(key) || '#64748b',
              count: 1
            });
          }
        }
      });
    });

    return Array.from(tagMap.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    });
  }, [tagDefs, allEntities, tagColorMap]);

  const handleDropSection = (targetIndex: number) => {
    if (
      draggedSectionIndex === null ||
      draggedSectionIndex === targetIndex ||
      draggedSectionIndex < 0 ||
      draggedSectionIndex >= entity.sections.length ||
      targetIndex < 0 ||
      targetIndex >= entity.sections.length
    ) {
      setDraggedSectionIndex(null);
      setDragOverSectionIndex(null);
      return;
    }
    const newSections = [...entity.sections];
    const moved = newSections[draggedSectionIndex];
    if (!moved) {
      setDraggedSectionIndex(null);
      setDragOverSectionIndex(null);
      return;
    }
    newSections.splice(draggedSectionIndex, 1);
    newSections.splice(targetIndex, 0, moved);
    newSections.forEach((s, idx) => {
      if (s) s.order = idx + 1;
    });
    setEntity((prev) => ({
      ...prev,
      sections: newSections.filter(Boolean)
    }));
    setDraggedSectionIndex(null);
    setDragOverSectionIndex(null);
  };

  const handleAddSpecificTag = (tagToAdd: string) => {
    const trimmed = tagToAdd.trim().toLowerCase().replace(/^#/, '');
    if (trimmed && !(entity.tags || []).some((t) => t.toLowerCase().trim() === trimmed)) {
      setEntity((prev) => ({
        ...prev,
        tags: [...(prev.tags || []), trimmed]
      }));
    }
    setTagInput('');
  };

  const handleInsertWikiLink = (
    sectionId: string,
    fieldId: string,
    targetEntityName: string,
    targetProp?: 'caption'
  ) => {
    const wikiText = `[[${targetEntityName}]]`;
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => {
            if (f.id !== fieldId) return f;
            if (targetProp === 'caption') {
              const prevVal =
                typeof f.value === 'object' && f.value !== null
                  ? f.value
                  : { url: String(f.value || ''), caption: '' };
              const curCaption = prevVal.caption || '';
              const newCaption = curCaption ? `${curCaption} ${wikiText}` : wikiText;
              return { ...f, value: { ...prevVal, caption: newCaption } };
            }
            const curVal = typeof f.value === 'string' ? f.value : String(f.value ?? '');
            const newVal = curVal ? `${curVal} ${wikiText}` : wikiText;
            return { ...f, value: newVal };
          })
        };
      })
    }));
    setLinkPickerField(null);
    setLinkPickerFilter('');
  };

  // Sync if initial entity changes
  useEffect(() => {
    if (initialEntity) {
      setEntity(JSON.parse(JSON.stringify(initialEntity)));
      setIsSaving(false);
    }
  }, [initialEntity.id]);

  // Handle Ctrl+S / Cmd+S shortcut to save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSaveAll();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [entity]);

  // Modal for adding a field
  const [addingFieldToSectionId, setAddingFieldToSectionId] = useState<string | null>(null);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<FieldType>('text');
  const [newFieldTargetType, setNewFieldTargetType] = useState<string>('qualquer');
  const [newFieldSecrecy, setNewFieldSecrecy] = useState<FieldVisibility>('publico');

  // Modal for adding a section
  const [addingSectionOpen, setAddingSectionOpen] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');

  // Modal for customizing Wikipedia Infobox
  const [infoboxModalOpen, setInfoboxModalOpen] = useState(false);

  // Multi-image management state
  const [newExtraImageUrl, setNewExtraImageUrl] = useState('');

  // Handle image upload from file (primary portrait)
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setEntity((prev) => ({
        ...prev,
        image: reader.result as string,
        updatedAt: new Date().toISOString()
      }));
    };
    reader.readAsDataURL(file);
  };

  // Handle uploading multiple additional images
  const handleMultipleImagesUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileList = Array.from(files) as File[];
    let loadedCount = 0;
    const newUrls: string[] = [];

    fileList.forEach((file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result) {
          newUrls.push(reader.result as string);
        }
        loadedCount++;
        if (loadedCount === fileList.length) {
          setEntity((prev) => {
            const currentMain = prev.image;
            let nextMain = currentMain;
            const existingImages = prev.images || [];
            const imagesToAdd = [...newUrls];

            if (!nextMain && imagesToAdd.length > 0) {
              nextMain = imagesToAdd.shift();
            }

            return {
              ...prev,
              image: nextMain,
              images: [...existingImages, ...imagesToAdd],
              updatedAt: new Date().toISOString()
            };
          });
        }
      };
      reader.readAsDataURL(file);
    });
  };

  // Add extra image from URL
  const handleAddExtraImageUrl = () => {
    if (!newExtraImageUrl.trim()) return;
    const url = newExtraImageUrl.trim();
    setEntity((prev) => {
      if (!prev.image) {
        return { ...prev, image: url, updatedAt: new Date().toISOString() };
      }
      return {
        ...prev,
        images: [...(prev.images || []), url],
        updatedAt: new Date().toISOString()
      };
    });
    setNewExtraImageUrl('');
  };

  // Remove additional image
  const handleRemoveExtraImage = (idxToRemove: number) => {
    setEntity((prev) => ({
      ...prev,
      images: (prev.images || []).filter((_, idx) => idx !== idxToRemove),
      updatedAt: new Date().toISOString()
    }));
  };

  // Promote an extra image to main portrait
  const handlePromoteToMainImage = (urlToPromote: string, idx: number) => {
    setEntity((prev) => {
      const oldMain = prev.image;
      const nextImages = (prev.images || []).filter((_, i) => i !== idx);
      if (oldMain) {
        nextImages.unshift(oldMain);
      }
      return {
        ...prev,
        image: urlToPromote,
        images: nextImages,
        updatedAt: new Date().toISOString()
      };
    });
  };

  const handleExportObsidian = () => {
    const md = generateObsidianMarkdown(entity);
    const cleanName = (entity.name || 'ficha').replace(/[/\\?%*:|"<>]/g, '-');
    downloadMarkdownFile(`${cleanName}.md`, md);
  };

  const handleAddTag = () => {
    const trimmed = tagInput.trim().toLowerCase().replace(/^#/, '');
    if (trimmed && !(entity.tags || []).some((t) => t.toLowerCase().trim() === trimmed)) {
      setEntity((prev) => ({
        ...prev,
        tags: [...(prev.tags || []), trimmed]
      }));
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setEntity((prev) => ({
      ...prev,
      tags: (prev.tags || []).filter((t) => t.toLowerCase().trim() !== tagToRemove.toLowerCase().trim())
    }));
  };

  // Section operations
  const handleAddSection = () => {
    if (!newSectionTitle.trim()) return;
    const newSec: EntitySection = {
      id: `sec_${Date.now()}`,
      title: newSectionTitle.trim(),
      order: entity.sections.length + 1,
      fields: []
    };
    setEntity((prev) => ({
      ...prev,
      sections: [...prev.sections, newSec]
    }));
    setNewSectionTitle('');
    setAddingSectionOpen(false);
  };

  const handleDeleteSection = (secId: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== secId)
    }));
    setConfirmDeleteSectionId(null);
  };

  const handleMoveSection = (index: number, direction: 'up' | 'down') => {
    const newSections = [...entity.sections];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newSections.length) return;

    const temp = newSections[index];
    newSections[index] = newSections[targetIdx];
    newSections[targetIdx] = temp;

    setEntity((prev) => ({
      ...prev,
      sections: newSections
    }));
  };

  // Field operations
  const handleOpenAddField = (sectionId: string) => {
    setAddingFieldToSectionId(sectionId);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldTargetType('qualquer');
    setNewFieldSecrecy('publico');
  };

  const handleConfirmAddField = () => {
    if (!addingFieldToSectionId) return;

    const newField: EntityField = {
      id: `f_${Date.now()}`,
      label: newFieldLabel.trim(),
      type: newFieldType,
      value:
        newFieldType === 'image'
          ? { url: '', caption: '' }
          : newFieldType === 'checkbox'
          ? false
          : newFieldType === 'multi-reference'
          ? []
          : '',
      order: 99,
      visible: true,
      secrecy: newFieldSecrecy,
      referenceTargetType: newFieldType === 'reference' ? (newFieldTargetType as any) : undefined
    };

    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== addingFieldToSectionId) return sec;
        return {
          ...sec,
          fields: [...sec.fields, newField]
        };
      })
    }));

    setAddingFieldToSectionId(null);
  };

  const handleImageFieldUpload = (
    sectionId: string,
    fieldId: string,
    e: React.ChangeEvent<HTMLInputElement>,
    existingCaption = '',
    existingCaptionAlign?: TextAlignment
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      handleUpdateFieldValue(sectionId, fieldId, {
        url,
        caption: existingCaption,
        captionAlign: existingCaptionAlign
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateImageFieldValue = (
    sectionId: string,
    fieldId: string,
    url: string,
    caption = '',
    captionAlign?: TextAlignment
  ) => {
    handleUpdateFieldValue(sectionId, fieldId, { url, caption, captionAlign });
  };

  const handleUpdateFieldAlign = (sectionId: string, fieldId: string, align: TextAlignment) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => {
            if (f.id !== fieldId) return f;
            return { ...f, align };
          })
        };
      })
    }));
  };

  const handleUpdateFieldValue = (sectionId: string, fieldId: string, val: any) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => {
            if (f.id !== fieldId) return f;
            return { ...f, value: val };
          })
        };
      })
    }));
  };

  const handleUpdateFieldLabel = (sectionId: string, fieldId: string, newLabel: string) => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f) => {
            if (f.id !== fieldId) return f;
            return { ...f, label: newLabel };
          })
        };
      })
    }));
  };

  const handleMoveField = (sectionId: string, fieldIndex: number, direction: 'up' | 'down') => {
    setEntity((prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const targetIdx = direction === 'up' ? fieldIndex - 1 : fieldIndex + 1;
        if (targetIdx < 0 || targetIdx >= sec.fields.length) return sec;
        const newFields = [...sec.fields];
        const temp = newFields[fieldIndex];
        newFields[fieldIndex] = newFields[targetIdx];
        newFields[targetIdx] = temp;
        return { ...sec, fields: newFields };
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
  };

  const handleSaveAll = () => {
    setIsSaving(true);
    const updated = {
      ...entity,
      name: entity.name?.trim() || 'Sem Título',
      updatedAt: new Date().toISOString()
    };
    onSave(updated);
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onCancel}
            className="p-2 rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Cancelar e voltar"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] codex-theme-heading">
              Editando: {entity.name || 'Novo Registro'}
            </h1>
            <span className="text-xs text-[var(--text-muted)] font-mono uppercase">
              Categoria: {entity.type}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Obsidian Export */}
          <button
            type="button"
            onClick={handleExportObsidian}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20 cursor-pointer transition-colors shadow-2xs"
            title="Exportar ficha completa como Markdown (.md) compatível com Obsidian"
          >
            <FileDown size={13} />
            <span className="hidden sm:inline">Exportar .md (Obsidian)</span>
            <span className="sm:hidden">.md</span>
          </button>

          <button
            type="button"
            onClick={() => setInfoboxModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer transition-colors shadow-2xs"
            title="Personalizar quais itens e em qual ordem aparecem na Ficha da Wikipédia (Infobox)"
          >
            <SlidersHorizontal size={13} className="text-[var(--accent)]" />
            <span>Ficha Wikipédia (Infobox)</span>
          </button>
          <button
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-md border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={handleSaveAll}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-4 py-1.5 codex-btn-primary text-xs cursor-pointer disabled:opacity-50"
          >
            <Save size={14} />
            <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        </div>
      </div>

      {/* Main Identity Form Box */}
      <div className="codex-panel border rounded-lg p-6 space-y-5">
        <h2 className="text-xs font-mono uppercase tracking-widest text-[var(--text-muted)] border-b border-[var(--border-color)] pb-2">
          Identificação Central & Mídia
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Portrait Image Upload */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono block">
              Retrato Principal
            </label>

            <div className="flex flex-col items-center gap-3">
              {entity.image ? (
                <div className="relative group w-36 h-48 rounded border-2 border-[var(--border-strong)] overflow-hidden">
                  <img src={entity.image} alt={entity.name} className="w-full h-full object-cover" />
                  <button
                    onClick={() => setEntity((prev) => ({ ...prev, image: undefined }))}
                    className="absolute top-1 right-1 p-1 rounded bg-black/70 text-white hover:bg-black cursor-pointer"
                    title="Remover imagem"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <label className="w-36 h-48 rounded border-2 border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col items-center justify-center p-3 text-center cursor-pointer hover:border-[var(--text-muted)] transition-colors">
                  <Upload size={20} className="text-[var(--text-muted)] mb-1" />
                  <span className="text-[11px] font-semibold text-[var(--text-primary)]">Escolher Capa Principal</span>
                  <span className="text-[9px] text-[var(--text-muted)] mt-1">Armazenada localmente</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />
                </label>
              )}

              {entity.image && (
                <label className="text-xs text-[var(--accent)] hover:underline cursor-pointer">
                  Substituir capa principal
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />
                </label>
              )}

              {/* Multi-image gallery for wiki & ficha */}
              <div className="w-full pt-3 border-t border-[var(--border-color)]/70 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono">
                    Galeria da Wiki (Fotos Extras)
                  </span>
                  <span className="text-[10px] text-[var(--accent)] font-mono">
                    {(entity.images?.length || 0) + (entity.image ? 1 : 0)} fotos
                  </span>
                </div>

                {/* Thumbnails of additional images */}
                {entity.images && entity.images.length > 0 && (
                  <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-1 bg-[var(--bg-secondary)]/50 rounded border border-[var(--border-color)]">
                    {entity.images.map((imgUrl, idx) => (
                      <div key={idx} className="relative group w-full aspect-square rounded overflow-hidden border border-[var(--border-color)] bg-black/10">
                        <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePromoteToMainImage(imgUrl, idx)}
                            className="p-1 rounded bg-amber-500/80 hover:bg-amber-500 text-white cursor-pointer"
                            title="Tornar esta a foto principal de capa"
                          >
                            <Star size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraImage(idx)}
                            className="p-1 rounded bg-rose-600/80 hover:bg-rose-600 text-white cursor-pointer"
                            title="Remover foto da galeria"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Upload extra images or URL */}
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors">
                    <Upload size={13} className="text-[var(--accent)]" />
                    <span>+ Adicionar Mais Fotos</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={handleMultipleImagesUpload}
                      className="hidden"
                    />
                  </label>

                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newExtraImageUrl}
                      onChange={(e) => setNewExtraImageUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddExtraImageUrl();
                        }
                      }}
                      placeholder="Ou cole URL da foto..."
                      className="flex-1 px-2 py-1 text-[10px] rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddExtraImageUrl}
                      className="px-2 py-1 text-[10px] font-semibold rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Name, Subtitle, Category & Status */}
          <div className="md:col-span-2 space-y-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono block mb-1">
                Nome da Entidade *
              </label>
              <input
                type="text"
                value={entity.name}
                onChange={(e) => setEntity((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Ex: Arquiteta-Chefe, Estação Heliodoro, Astrolábio..."
                className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm font-semibold focus:outline-none focus:border-[var(--text-muted)]"
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono block mb-1">
                Subtítulo / Epíteto
              </label>
              <input
                type="text"
                value={entity.subtitle || ''}
                onChange={(e) => setEntity((prev) => ({ ...prev, subtitle: e.target.value }))}
                placeholder="Ex: Investigadora de Arquivo, Porto das Brumas..."
                className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--text-muted)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono block mb-1">
                  Categoria
                </label>
                <select
                  value={entity.type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setEntity((prev) => {
                      // If current folder doesn't belong to new category, reset folderId
                      const folderMatches = (folders || []).some(
                        (f) => f.id === prev.folderId && f.categoryId === nextType
                      );
                      return {
                        ...prev,
                        type: nextType,
                        folderId: folderMatches ? prev.folderId : undefined
                      };
                    });
                  }}
                  className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)] cursor-pointer font-medium"
                >
                  {(categories && categories.length > 0
                    ? categories
                    : [
                        { id: 'personagem', name: 'Personagem' },
                        { id: 'lugar', name: 'Lugar' },
                        { id: 'pais', name: 'País' },
                        { id: 'regiao', name: 'Região' },
                        { id: 'especie', name: 'Espécie' },
                        { id: 'religiao', name: 'Religião' },
                        { id: 'organizacao', name: 'Organização' },
                        { id: 'objeto', name: 'Objeto' },
                        { id: 'evento', name: 'Evento' },
                        { id: 'magia', name: 'Sistema de Magia' },
                        { id: 'conceito', name: 'Conceito' }
                      ]
                  ).map((cat: any) => (
                    <option
                      key={cat.id}
                      value={cat.id}
                      className="bg-[var(--bg-surface)] text-[var(--text-primary)] py-1.5"
                    >
                      {cat.singularName || cat.name || cat.label || cat.id}
                    </option>
                  ))}
                  {categories && categories.length > 0 && !categories.some((c) => c.id === entity.type) && (
                    <option
                      value={entity.type}
                      className="bg-[var(--bg-surface)] text-[var(--text-primary)] py-1.5"
                    >
                      {entity.type.charAt(0).toUpperCase() + entity.type.slice(1)} (Atual)
                    </option>
                  )}
                </select>
              </div>

              {/* Folder Selector */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono flex items-center gap-1">
                    <Folder size={12} className="text-[var(--accent)]" />
                    <span>Pasta / Grupo</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreateFolderModalOpen(true)}
                    className="text-[10px] text-[var(--accent)] hover:underline font-semibold cursor-pointer flex items-center gap-0.5"
                  >
                    <FolderPlus size={11} />
                    <span>+ Criar</span>
                  </button>
                </div>
                <select
                  value={entity.folderId || ''}
                  onChange={(e) => setEntity((prev) => ({ ...prev, folderId: e.target.value || undefined }))}
                  className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)] cursor-pointer font-medium"
                >
                  <option value="" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    Sem Pasta (Raiz da Categoria)
                  </option>
                  {availableFolders.map((f) => (
                    <option key={f.id} value={f.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      📁 {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono block mb-1">
                  Status no Cânone
                </label>
                <select
                  value={entity.status}
                  onChange={(e) => setEntity((prev) => ({ ...prev, status: e.target.value as EntityStatus }))}
                  className="w-full px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs focus:outline-none"
                >
                  <option value="canonico">Canônico</option>
                  <option value="provisorio">Provisório</option>
                  <option value="alternativo">Alternativo</option>
                  <option value="descartado">Descartado</option>
                </select>
              </div>
            </div>

            {/* Tags Manager */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono">
                  Tags & Marcadores
                </label>
                {onOpenTagManager && (
                  <button
                    type="button"
                    onClick={onOpenTagManager}
                    className="text-[11px] text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Settings size={12} />
                    <span>Gerenciar Cores & Tags</span>
                  </button>
                )}
              </div>

              {/* Active Tags */}
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                {(entity.tags || []).map((tag) => {
                  const tagColor = tagColorMap.get(tag.toLowerCase().trim()) || 'var(--border-strong)';
                  return (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full text-white shadow-xs"
                      style={{ backgroundColor: tagColor }}
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="text-white/80 hover:text-white cursor-pointer ml-0.5"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  );
                })}
              </div>

              {/* Tag Input & Suggestions */}
              <div className="space-y-2">
                <div className="flex gap-2 relative">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Buscar tag existente ou digitar nova tag..."
                      className="w-full px-3 py-1.5 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    {/* Live Autocomplete Suggestions dropdown */}
                    {tagInput.trim() && (
                      (() => {
                        const searchLower = tagInput.trim().toLowerCase().replace(/^#/, '');
                        const matchingTags = allProjectTags.filter(
                          (t) =>
                            t.name.toLowerCase().includes(searchLower) &&
                            !(entity.tags || []).some((et) => et.toLowerCase().trim() === t.name.toLowerCase().trim())
                        );
                        if (matchingTags.length === 0) return null;
                        return (
                          <div className="absolute left-0 right-0 top-full mt-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-md shadow-lg z-30 max-h-40 overflow-y-auto py-1 divide-y divide-[var(--border-color)]">
                            <div className="px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider bg-[var(--bg-secondary)]">
                              Sugestões encontradas:
                            </div>
                            {matchingTags.map((t) => (
                              <button
                                key={t.name}
                                type="button"
                                onClick={() => handleAddSpecificTag(t.name)}
                                className="w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between hover:bg-[var(--accent)]/10 hover:text-[var(--accent)] cursor-pointer transition-colors"
                              >
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: t.color }}
                                  />
                                  <span className="font-medium">#{t.name}</span>
                                </span>
                                {t.count > 0 && (
                                  <span className="text-[10px] text-[var(--text-muted)]">
                                    {t.count} {t.count === 1 ? 'entidade' : 'entidades'}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="px-3 py-1.5 rounded bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer shadow-xs shrink-0 flex items-center gap-1"
                    title="Adicionar tag digitada"
                  >
                    <Plus size={13} />
                    <span>+ Criar Tag</span>
                  </button>
                </div>

                {/* Available Project Tags Palette */}
                <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider block">
                      Tags existentes no projeto ({allProjectTags.length}):
                    </span>
                    {onOpenTagManager && (
                      <button
                        type="button"
                        onClick={onOpenTagManager}
                        className="text-[10px] text-[var(--accent)] hover:underline flex items-center gap-0.5 cursor-pointer font-medium"
                      >
                        <Settings size={10} />
                        <span>Gerenciar</span>
                      </button>
                    )}
                  </div>

                  {(() => {
                    const availableTags = allProjectTags.filter(
                      (t) => !(entity.tags || []).some((et) => et.toLowerCase().trim() === t.name.toLowerCase().trim())
                    );

                    if (allProjectTags.length === 0) {
                      return (
                        <p className="text-[11px] text-[var(--text-muted)] italic py-1">
                          Nenhuma tag criada no projeto ainda. Digite uma tag acima e clique em "+ Criar Tag" para começar.
                        </p>
                      );
                    }

                    if (availableTags.length === 0) {
                      return (
                        <p className="text-[11px] text-[var(--text-muted)] italic py-1">
                          Todas as tags do projeto já foram adicionadas a esta entidade.
                        </p>
                      );
                    }

                    return (
                      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1 pt-0.5">
                        {availableTags.map((t) => (
                          <button
                            key={t.name}
                            type="button"
                            onClick={() => handleAddSpecificTag(t.name)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--accent)]/10 hover:border-[var(--accent)] text-[var(--text-primary)] cursor-pointer transition-all shadow-2xs group"
                            title={`Clique para adicionar tag #${t.name} à entidade`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                              style={{ backgroundColor: t.color }}
                            />
                            <span>#{t.name}</span>
                            {t.count > 0 && (
                              <span className="text-[10px] text-[var(--text-muted)] group-hover:text-[var(--accent)] font-mono">
                                ({t.count})
                              </span>
                            )}
                            <Plus size={11} className="text-[var(--text-muted)] group-hover:text-[var(--accent)] ml-0.5 opacity-60 group-hover:opacity-100" />
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTIONS AND FIELDS MANAGER WITH DRAG & DROP */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--text-primary)] font-mono codex-theme-heading">
              Seções & Campos Estruturados
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Arraste as seções com o mouse para reorganizar a ordem de exibição na ficha.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInfoboxModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-xs font-semibold hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer shadow-2xs transition-colors"
              title="Personalizar os itens e ordem exibidos na Ficha Wikipédia"
            >
              <SlidersHorizontal size={13} className="text-[var(--accent)]" />
              <span>Configurar Infobox</span>
            </button>
            <button
              onClick={() => setAddingSectionOpen(true)}
              className="flex items-center gap-1 px-3 py-1.5 codex-btn-primary text-xs cursor-pointer"
            >
              <Plus size={13} />
              <span>Nova Seção</span>
            </button>
          </div>
        </div>

        {/* Sections list with Drag & Drop */}
        {(entity.sections || []).map((section, secIdx) => {
          const isDragging = draggedSectionIndex === secIdx;
          const isOver = dragOverSectionIndex === secIdx;

          return (
            <div
              key={section.id}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-codex-section')) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverSectionIndex !== secIdx) {
                    setDragOverSectionIndex(secIdx);
                  }
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverSectionIndex(null);
                }
              }}
              onDrop={(e) => {
                const rawIdx = e.dataTransfer.getData('application/x-codex-section');
                if (rawIdx !== '') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropSection(secIdx);
                }
              }}
              className={`codex-panel border rounded-lg p-5 space-y-4 transition-all ${
                isOver ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30 scale-[1.01]' : 'border-[var(--border-color)]'
              } ${isDragging ? 'opacity-40' : 'opacity-100'}`}
            >
              {/* Section Header with controls and Drag Handle */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div
                    draggable={true}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.setData('application/x-codex-section', String(secIdx));
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggedSectionIndex(secIdx);
                    }}
                    onDragEnd={() => {
                      setDraggedSectionIndex(null);
                      setDragOverSectionIndex(null);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing rounded hover:bg-[var(--bg-secondary)]"
                    title="Segure e arraste para mudar a posição desta seção na ficha"
                  >
                    <GripVertical size={16} />
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)] font-bold">
                    {secIdx + 1}.
                  </span>
                  <input
                    type="text"
                    value={section.title}
                    onChange={(e) => {
                      const newTitle = e.target.value;
                      setEntity((prev) => ({
                        ...prev,
                        sections: (prev.sections || []).map((s) => (s.id === section.id ? { ...s, title: newTitle } : s))
                      }));
                    }}
                    className="min-w-0 flex-1 text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] font-mono bg-transparent border-b border-dashed border-[var(--border-color)] focus:outline-none focus:border-[var(--text-primary)]"
                  />
                  {section.secrecy === 'autor' && (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-red-600 text-white">
                      [AUTOR]
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMoveSection(secIdx, 'up')}
                    disabled={secIdx === 0}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                    title="Mover seção para cima"
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveSection(secIdx, 'down')}
                    disabled={secIdx === (entity.sections || []).length - 1}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                    title="Mover seção para baixo"
                  >
                    <ChevronDown size={14} />
                  </button>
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
                      className="p-1 rounded text-[var(--text-muted)] hover:text-red-600 cursor-pointer ml-1"
                      title="Excluir seção"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Fields Inside Section */}
              <div className="space-y-3">
                {(section.fields || []).map((field, fIdx) => {
                  const isFieldNameless = !field.label || !field.label.trim();

                  return (
                    <div
                      key={field.id}
                      className={`rounded transition-all ${
                        isFieldNameless
                          ? 'p-2.5 border border-dashed border-[var(--border-color)]/80 bg-[var(--bg-surface)]/70 space-y-2'
                          : 'p-3.5 border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-2.5'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          {/* EDITABLE FIELD TITLE / LABEL */}
                          <div className="flex items-center gap-1.5 flex-1 max-w-sm">
                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => handleUpdateFieldLabel(section.id, field.id, e.target.value)}
                              placeholder="Título (vazio = parágrafo sem nome)..."
                              className={`text-xs font-mono bg-transparent border-b border-dashed border-[var(--border-color)] hover:border-[var(--accent)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] px-1.5 py-0.5 rounded transition-all focus:outline-none w-full ${
                                isFieldNameless ? 'text-[var(--text-muted)] italic' : 'font-bold uppercase tracking-wider text-[var(--text-primary)]'
                              }`}
                              title="Clique para editar o título deste campo (deixe vazio para parágrafo livre sem título)"
                            />
                            <span className="text-[10px] text-[var(--text-muted)] opacity-60 shrink-0" title="Editar título do campo">
                              <Edit3 size={11} />
                            </span>
                          </div>

                          {isFieldNameless ? (
                            <span
                              className="text-[10px] font-mono text-[var(--accent)] italic px-1.5 py-0.2 rounded bg-[var(--accent)]/10 shrink-0 border border-[var(--accent)]/20"
                              title="Sem título: na Wikipédia este campo será exibido como parágrafo contínuo sem cabeçalho e com margem reduzida"
                            >
                              [Parágrafo Livre]
                            </span>
                          ) : (
                            <span className="text-[9px] font-mono text-[var(--text-muted)] uppercase px-1 rounded border border-[var(--border-color)] shrink-0">
                              {field.type}
                            </span>
                          )}

                          {field.secrecy === 'autor' && (
                            <span
                              className="text-[9px] font-mono shrink-0 font-bold"
                              style={{ color: 'var(--semantic-warn-fg)' }}
                            >
                              [Segredo]
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {/* Move field up/down within section */}
                          <button
                            type="button"
                            onClick={() => handleMoveField(section.id, fIdx, 'up')}
                            disabled={fIdx === 0}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 cursor-pointer"
                            title="Mover campo para cima nesta seção"
                          >
                            <ChevronUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveField(section.id, fIdx, 'down')}
                            disabled={fIdx === (section.fields || []).length - 1}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 cursor-pointer"
                            title="Mover campo para baixo nesta seção"
                          >
                            <ChevronDown size={13} />
                          </button>

                          {/* Text alignment toolbar for text and image fields */}
                          {(field.type === 'textarea' || field.type === 'text' || field.type === 'image') && (
                            <div className="flex items-center rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5 ml-1">
                              <button
                                type="button"
                                onClick={() => handleUpdateFieldAlign(section.id, field.id, 'left')}
                                className={`p-1 rounded text-xs transition-colors cursor-pointer ${
                                  (!field.align || field.align === 'left')
                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                                }`}
                                title="Alinhar à esquerda"
                              >
                                <AlignLeft size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateFieldAlign(section.id, field.id, 'center')}
                                className={`p-1 rounded text-xs transition-colors cursor-pointer ${
                                  field.align === 'center'
                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                                }`}
                                title="Centralizar texto"
                              >
                                <AlignCenter size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateFieldAlign(section.id, field.id, 'right')}
                                className={`p-1 rounded text-xs transition-colors cursor-pointer ${
                                  field.align === 'right'
                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                                }`}
                                title="Alinhar à direita"
                              >
                                <AlignRight size={12} />
                              </button>
                              {field.type !== 'image' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateFieldAlign(section.id, field.id, 'justify')}
                                  className={`p-1 rounded text-xs transition-colors cursor-pointer ${
                                    field.align === 'justify'
                                      ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                                  }`}
                                  title="Justificar texto"
                                >
                                  <AlignJustify size={12} />
                                </button>
                              )}
                            </div>
                          )}

                          {/* Wiki Link helper for text fields */}
                          {(field.type === 'textarea' || field.type === 'text') && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setLinkPickerField(
                                    linkPickerField?.fieldId === field.id && !linkPickerField?.targetProp
                                      ? null
                                      : { secId: section.id, fieldId: field.id }
                                  )
                                }
                                className="text-[11px] flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer ml-1 font-medium"
                                title="Inserir link para outra entidade ([[Nome]])"
                              >
                                <Link2 size={12} />
                                <span>+ Link [[Entidade]]</span>
                              </button>
                              {field.type === 'textarea' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const currentVal = String(field.value || '');
                                    handleUpdateFieldValue(
                                      section.id,
                                      field.id,
                                      currentVal ? `${currentVal}\n<center>Texto centralizado</center>` : '<center>Texto centralizado</center>'
                                    );
                                  }}
                                  className="text-[11px] flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer ml-1 font-medium"
                                  title="Inserir bloco centralizado (<center>...</center>)"
                                >
                                  <AlignCenter size={11} />
                                  <span>&lt;center&gt;</span>
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteField(section.id, field.id)}
                            className="text-[var(--text-muted)] hover:text-red-600 cursor-pointer ml-1 p-1"
                            title="Remover este campo"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Wiki Link Quick Selector Popup */}
                      {linkPickerField?.fieldId === field.id && (
                        <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border-2 border-[var(--accent)] space-y-2 shadow-lg z-20">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)] flex items-center gap-1">
                              <Link2 size={12} className="text-[var(--accent)]" />
                              <span>
                                Inserir link de entidade {linkPickerField.targetProp === 'caption' ? 'na legenda da imagem' : 'no texto'}:
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setLinkPickerField(null);
                                setLinkPickerFilter('');
                              }}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded hover:bg-[var(--bg-secondary)] cursor-pointer"
                              title="Fechar"
                            >
                              <X size={12} />
                            </button>
                          </div>

                          <div className="relative">
                            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                            <input
                              type="text"
                              value={linkPickerFilter}
                              onChange={(e) => setLinkPickerFilter(e.target.value)}
                              placeholder="Buscar entidade por nome ou tipo..."
                              className="w-full pl-7 pr-2.5 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                              autoFocus
                            />
                          </div>

                          <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-color)] text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)]">
                            {allEntities
                              .filter((e) => e.id !== entity.id)
                              .filter((e) => {
                                if (!linkPickerFilter.trim()) return true;
                                const q = linkPickerFilter.toLowerCase().trim();
                                return (e.name || '').toLowerCase().includes(q) || (e.type || '').toLowerCase().includes(q);
                              })
                              .map((other) => (
                                <button
                                  key={other.id}
                                  type="button"
                                  onClick={() => handleInsertWikiLink(section.id, field.id, other.name, linkPickerField.targetProp)}
                                  className="w-full text-left py-1.5 px-2 hover:bg-[var(--accent)]/10 flex items-center justify-between text-[var(--text-primary)] cursor-pointer transition-colors"
                                >
                                  <span className="font-semibold text-[var(--accent)]">[[{other.name}]]</span>
                                  <span className="text-[10px] text-[var(--text-muted)] uppercase px-1 rounded bg-[var(--bg-secondary)]">
                                    {other.type}
                                  </span>
                                </button>
                              ))}
                            {allEntities.filter((e) => e.id !== entity.id).length === 0 && (
                              <div className="p-3 text-center text-xs text-[var(--text-muted)]">
                                Nenhuma outra entidade cadastrada ainda.
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Input widget by type */}
                      {field.type === 'image' ? (
                        (() => {
                          const imgVal =
                            typeof field.value === 'object' && field.value !== null
                              ? (field.value as { url?: string; caption?: string })
                              : { url: String(field.value || ''), caption: '' };
                          const currentUrl = imgVal.url || '';
                          const currentCaption = imgVal.caption || '';

                          return (
                            <div className="space-y-3 p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                              <div className="flex flex-col sm:flex-row gap-3 items-start">
                                {currentUrl ? (
                                  <div className="relative group shrink-0 w-36 h-28 rounded-lg overflow-hidden border border-[var(--border-color)] bg-black/5 flex items-center justify-center">
                                    <img
                                      src={currentUrl}
                                      alt={currentCaption || field.label || 'Imagem'}
                                      className="w-full h-full object-cover"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateImageFieldValue(section.id, field.id, '', currentCaption)}
                                      className="absolute top-1 right-1 p-1 rounded-full bg-red-600 text-white hover:bg-red-700 opacity-90 hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                                      title="Remover Imagem"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="w-36 h-28 rounded-lg border-2 border-dashed border-[var(--border-color)] flex flex-col items-center justify-center text-[var(--text-muted)] p-2 text-center text-[10px] shrink-0 bg-[var(--bg-secondary)]/30">
                                    <ImageIcon size={22} className="mb-1 opacity-50 text-[var(--accent)]" />
                                    <span>Sem imagem</span>
                                  </div>
                                )}

                                <div className="flex-1 space-y-2 w-full">
                                  <div className="flex items-center gap-2">
                                    <label className="px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] font-medium cursor-pointer flex items-center gap-1.5 transition-colors shadow-2xs">
                                      <Upload size={13} className="text-[var(--accent)]" />
                                      <span>Upload do Computador</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => handleImageFieldUpload(section.id, field.id, e, currentCaption)}
                                      />
                                    </label>
                                    <span className="text-[10px] text-[var(--text-muted)]">ou insira link web:</span>
                                  </div>

                                  <input
                                    type="text"
                                    value={currentUrl}
                                    onChange={(e) => handleUpdateImageFieldValue(section.id, field.id, e.target.value, currentCaption)}
                                    placeholder="https://exemplo.com/ilustracao.png ou cole link da imagem..."
                                    className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                                  />

                                  {/* Caption input with wiki link support and alignment */}
                                  {(() => {
                                    const currentCaptionAlign: TextAlignment =
                                      typeof field.value === 'object' && field.value !== null
                                        ? field.value.captionAlign || 'left'
                                        : 'left';

                                    return (
                                      <div className="space-y-1 pt-1">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                                            Legenda da Imagem (opcional — links [[Entidade]] e alinhamento):
                                          </span>
                                          <div className="flex items-center gap-1.5">
                                            {/* Caption alignment toolbar */}
                                            <div className="flex items-center rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateImageFieldValue(
                                                    section.id,
                                                    field.id,
                                                    currentUrl,
                                                    currentCaption,
                                                    'left'
                                                  )
                                                }
                                                className={`p-1 rounded text-xs cursor-pointer ${
                                                  currentCaptionAlign === 'left'
                                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                                }`}
                                                title="Legenda à esquerda"
                                              >
                                                <AlignLeft size={11} />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateImageFieldValue(
                                                    section.id,
                                                    field.id,
                                                    currentUrl,
                                                    currentCaption,
                                                    'center'
                                                  )
                                                }
                                                className={`px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1 cursor-pointer ${
                                                  currentCaptionAlign === 'center'
                                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                                }`}
                                                title="Centralizar legenda"
                                              >
                                                <AlignCenter size={11} />
                                                <span>Centro</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateImageFieldValue(
                                                    section.id,
                                                    field.id,
                                                    currentUrl,
                                                    currentCaption,
                                                    'right'
                                                  )
                                                }
                                                className={`p-1 rounded text-xs cursor-pointer ${
                                                  currentCaptionAlign === 'right'
                                                    ? 'bg-[var(--accent)] text-white shadow-2xs font-semibold'
                                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                                }`}
                                                title="Legenda à direita"
                                              >
                                                <AlignRight size={11} />
                                              </button>
                                            </div>

                                            <button
                                              type="button"
                                              onClick={() =>
                                                setLinkPickerField(
                                                  linkPickerField?.fieldId === field.id && linkPickerField?.targetProp === 'caption'
                                                    ? null
                                                    : { secId: section.id, fieldId: field.id, targetProp: 'caption' }
                                                )
                                              }
                                              className="text-[11px] flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer font-medium ml-1"
                                              title="Inserir link para outra entidade na legenda"
                                            >
                                              <Link2 size={11} />
                                              <span>+ Link na Legenda</span>
                                            </button>
                                          </div>
                                        </div>
                                        <input
                                          type="text"
                                          value={currentCaption}
                                          onChange={(e) =>
                                            handleUpdateImageFieldValue(
                                              section.id,
                                              field.id,
                                              currentUrl,
                                              e.target.value,
                                              currentCaptionAlign
                                            )
                                          }
                                          placeholder="Ex: Gravura antiga retratando [[Porto de Bruma Branca]], circa ano 412..."
                                          className={`w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] font-serif italic ${
                                            currentCaptionAlign === 'center'
                                              ? 'text-center'
                                              : currentCaptionAlign === 'right'
                                              ? 'text-right'
                                              : 'text-left'
                                          }`}
                                        />
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          );
                        })()
                      ) : field.type === 'textarea' ? (
                        <WikilinkTextarea
                          value={field.value || ''}
                          onChange={(val) => handleUpdateFieldValue(section.id, field.id, val)}
                          rows={3}
                          placeholder={field.placeholder || 'Digite aqui... Digite [[ para referenciar fichas ou # para tags'}
                          className={`w-full px-3 py-2 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none leading-relaxed ${
                            field.align === 'center'
                              ? 'text-center'
                              : field.align === 'right'
                              ? 'text-right'
                              : field.align === 'justify'
                              ? 'text-justify'
                              : 'text-left'
                          }`}
                          allEntities={allEntities}
                          categories={categories}
                          tagDefs={tagDefs}
                        />
                      ) : field.type === 'reference' ? (
                        <select
                          value={field.value || ''}
                          onChange={(e) => handleUpdateFieldValue(section.id, field.id, e.target.value)}
                          className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                        >
                          <option value="">-- Selecione uma entidade existente --</option>
                          {allEntities
                            .filter((e) => e.id !== entity.id)
                            .map((target) => (
                              <option key={target.id} value={target.id}>
                                [{((target.type || 'item')).toUpperCase()}] {target.name}
                              </option>
                            ))}
                        </select>
                      ) : field.type === 'checkbox' ? (
                        <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(field.value)}
                            onChange={(e) => handleUpdateFieldValue(section.id, field.id, e.target.checked)}
                          />
                          <span>{field.label || 'Opção'} ativo / verdadeiro</span>
                        </label>
                      ) : field.type === 'select' && field.options ? (
                        <select
                          value={field.value || ''}
                          onChange={(e) => handleUpdateFieldValue(section.id, field.id, e.target.value)}
                          className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                        >
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type === 'number' ? 'number' : 'text'}
                          value={field.value ?? ''}
                          onChange={(e) => handleUpdateFieldValue(section.id, field.id, e.target.value)}
                          placeholder={field.placeholder || ''}
                          className={`w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none ${
                            field.align === 'center'
                              ? 'text-center'
                              : field.align === 'right'
                              ? 'text-right'
                              : field.align === 'justify'
                              ? 'text-justify'
                              : 'text-left'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}

              {/* Button to add field to this section */}
              <button
                type="button"
                onClick={() => handleOpenAddField(section.id)}
                className="w-full py-2 border border-dashed border-[var(--border-color)] rounded text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--text-muted)] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus size={13} />
                <span>Adicionar Campo nesta Seção</span>
              </button>
            </div>
          </div>
        );
      })}
      </div>

      {/* Modal: Add Section */}
      {addingSectionOpen && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="codex-modal border rounded-lg p-6 max-w-md w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] font-mono codex-theme-heading">
                Criar Nova Seção
              </h3>
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                  Título da Seção
                </label>
                <input
                  type="text"
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  placeholder="Ex: Sistema de Poderes, Cronologia Pessoal, Família..."
                  className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  autoFocus
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setAddingSectionOpen(false)}
                  className="px-3.5 py-1.5 rounded text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleAddSection}
                  className="px-3.5 py-1.5 codex-btn-primary text-xs cursor-pointer"
                >
                  Adicionar Seção
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Add Field */}
      {addingFieldToSectionId && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="codex-modal border rounded-lg p-6 max-w-md w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] font-mono codex-theme-heading">
                Novo Campo Personalizado
              </h3>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Nome do Campo
                  </label>
                  <span className="text-[10px] text-[var(--text-muted)] italic">
                    (Opcional — deixe vazio para parágrafo livre sem título)
                  </span>
                </div>
                <input
                  type="text"
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="Ex: Afinidade Elemental, ou deixe vazio para parágrafo..."
                  className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                    Tipo de Dado
                  </label>
                  <select
                    value={newFieldType}
                    onChange={(e) => setNewFieldType(e.target.value as FieldType)}
                    className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="text">Texto Curto</option>
                    <option value="textarea">Texto Longo (Parágrafo / Prosa)</option>
                    <option value="image">Imagem (com Legenda e Links)</option>
                    <option value="number">Número</option>
                    <option value="date">Datação / Época</option>
                    <option value="reference">Referência a outra Entidade</option>
                    <option value="checkbox">Sim / Não (Checkbox)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                    Sigilo / Visibilidade
                  </label>
                  <select
                    value={newFieldSecrecy}
                    onChange={(e) => setNewFieldSecrecy(e.target.value as FieldVisibility)}
                    className="w-full px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="publico">Público (Mundo)</option>
                    <option value="autor">Segredo do Autor</option>
                    <option value="revelacao">Revelação Futura</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setAddingFieldToSectionId(null)}
                  className="px-3.5 py-1.5 rounded text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmAddField}
                  className="px-3.5 py-1.5 codex-btn-primary text-xs cursor-pointer"
                >
                  Inserir Campo
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Wikipedia Infobox Configuration Modal */}
      {infoboxModalOpen && (
        <InfoboxConfigModal
          entity={entity}
          allEntities={allEntities}
          isOpen={infoboxModalOpen}
          onClose={() => setInfoboxModalOpen(false)}
          onSave={(newInfoboxConfig) => {
            setEntity((prev) => ({
              ...prev,
              infoboxConfig: newInfoboxConfig
            }));
          }}
        />
      )}

      {/* Quick Folder Creation Modal */}
      {createFolderModalOpen && (
        <FolderModal
          isOpen={createFolderModalOpen}
          onClose={() => setCreateFolderModalOpen(false)}
          categoryId={entity.type}
          categories={categories}
          onSave={(folderData) => {
            if (onCreateFolder) {
              onCreateFolder(folderData);
            }
          }}
        />
      )}
    </div>
  );
};
