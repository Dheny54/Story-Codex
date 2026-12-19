import React from 'react';
import {
  Sparkles,
  Users,
  Shield,
  MapPin,
  Flag,
  Orbit,
  Dna,
  Ghost,
  Building2,
  Flame,
  Languages,
  BookOpen,
  Settings,
  Layers,
  X,
} from 'lucide-react';
import { useNomen } from '../../context/NomenContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { activeSection, setActiveSection, catalog, profiles, families } = useNomen();

  const NAV_ITEMS = [
    { id: 'gerador', label: '1. Gerador Geral', icon: Sparkles },
    { id: 'personagens', label: '2. Personagens', icon: Users },
    { id: 'sobrenomes', label: '3. Sobrenomes', icon: Shield },
    { id: 'lugares', label: '4. Lugares', icon: MapPin },
    { id: 'nacoes', label: '5. Nações e Regiões', icon: Flag },
    { id: 'astronomia', label: '6. Planetas e Astronomia', icon: Orbit },
    { id: 'especies', label: '7. Espécies e Linhagens', icon: Dna },
    { id: 'criaturas', label: '8. Criaturas e Entidades', icon: Ghost },
    { id: 'organizacoes', label: '9. Organizações e Instituições', icon: Building2 },
    { id: 'religioes', label: '10. Religiões e Divindades', icon: Flame },
    { id: 'perfis', label: '11. Perfis Linguísticos', icon: Languages, badge: profiles.length },
    { id: 'familias', label: '12. Casas e Famílias', icon: Shield, badge: families.length },
    { id: 'catalogo', label: '13. Meu Catálogo', icon: BookOpen, badge: catalog.length },
    { id: 'configuracoes', label: '14. Configurações', icon: Settings },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`codex-sidebar fixed md:sticky top-0 left-0 z-50 md:z-20 h-dvh md:h-full w-64 bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col justify-between transition-all duration-200 ease-in-out shrink-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          {/* Brand header */}
          <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold codex-theme-heading text-[var(--text-primary)] tracking-wider">
                  NOMEN
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase px-1.5 py-0.5 rounded border border-[var(--border-color)]" style={{ color: 'var(--accent)', backgroundColor: 'var(--accent-light)' }}>
                  LAB
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] font-editorial block mt-0.5">
                Laboratório de Nomenclatura
              </span>
            </div>

            <button
              onClick={onClose}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] md:hidden"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Items (Scrollable) */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1 text-xs">
            <span className="px-2.5 py-1 text-[10px] uppercase font-semibold tracking-wider text-[var(--text-muted)] block mb-1">
              SEÇÕES DO LABORATÓRIO
            </span>

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }} />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {typeof item.badge === 'number' && (
                    <span className="text-[10px] font-mono font-normal text-[var(--text-muted)] px-1.5 py-0.2 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Footer status unboxed */}
          <div className="p-3 border-t border-[var(--border-color)] text-[11px] text-[var(--text-muted)] shrink-0">
            <div className="flex items-center justify-between">
              <span>Catálogo: {catalog.length} itens</span>
              <span aria-hidden="true">·</span>
              <span>{profiles.length} identidades</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
