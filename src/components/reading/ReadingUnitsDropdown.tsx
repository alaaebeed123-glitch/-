import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Layers } from 'lucide-react';
import {
  READING_DROPDOWN_STAGES,
  getReadingUnitById,
} from '../../data/platformCurriculum';
import { playTabSwitch } from '../../utils/feedbackEffects';
import { useDropdownViewportBounds } from '../../hooks/useDropdownViewportBounds';

interface ReadingUnitsDropdownProps {
  currentUnitId: string;
  currentSubTab?: string;
  currentFilterType?: string;
  onSelectUnit: (unitId: string, subTab: string, filterType?: string) => void;
}

export const ReadingUnitsDropdown: React.FC<ReadingUnitsDropdownProps> = ({
  currentUnitId,
  onSelectUnit,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useDropdownViewportBounds({
    open: dropdownOpen,
    triggerRef: dropdownRef,
    panelRef,
    defaultMaxGroupsHeight: 540,
  });

  const normalizedUnitId = getReadingUnitById(currentUnitId).id;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    }
    function handleWindowBlur() {
      if (document.activeElement?.tagName === 'IFRAME') {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  return (
    <div className="topic-switcher-container" ref={dropdownRef}>
      <button
        type="button"
        id="reading-units-selector-btn"
        className={`topic-switcher-btn ${dropdownOpen ? 'is-open' : ''}`}
        onClick={() => setDropdownOpen((prev) => !prev)}
        aria-expanded={dropdownOpen}
        aria-haspopup="menu"
        aria-label="قائمة الأقسام الرئيسية"
      >
        <Layers className="topic-switcher-icon" strokeWidth={2.1} aria-hidden="true" />
        <span className="topic-switcher-text">الأقسام الرئيسية</span>
        <ChevronDown
          className={`topic-switcher-chevron ${dropdownOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {dropdownOpen && (
          <motion.div
            ref={panelRef}
            initial="closed"
            animate="open"
            exit="closed"
            variants={{
              closed: {
                opacity: 0,
                y: -8,
                transition: {
                  duration: 0.13,
                  ease: [0.4, 0, 1, 1],
                },
              },
              open: {
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.18,
                  ease: [0.16, 1, 0.3, 1],
                },
              },
            }}
            className="topic-dropdown-wrapper header-sections-dropdown-wrapper reading-units-dropdown-wrapper"
            role="menu"
            aria-label="فهرس التدريبات ومنهج نور البيان"
          >
            <span className="topic-dropdown-caret" aria-hidden="true" />

            <div className="topic-dropdown-menu">
              <div className="header-sections-groups reading-units-stages-scroll">
                {READING_DROPDOWN_STAGES.map((stage, stageIndex) => {
                  const isDrillsStage = stage.id === 'drills';
                  const gridColsClass = isDrillsStage
                    ? 'is-drills-flex'
                    : 'is-cols-2';
                  return (
                    <section
                      key={stage.id}
                      className={`header-sections-group reading-dropdown-stage-group is-${stage.id} ${stageIndex > 0 ? 'has-divider' : ''}`}
                      aria-label={stage.title}
                    >
                      <header className="header-sections-group-header reading-dropdown-stage-header">
                        <span className="header-sections-group-title reading-dropdown-stage-title">
                          {stage.title}
                        </span>
                      </header>

                      <div className={`header-sections-grid ${gridColsClass} reading-units-dropdown-list`}>
                        {stage.items.map((item) => {
                          const isSelected = item.unitId === normalizedUnitId;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitem"
                              aria-current={isSelected ? 'page' : undefined}
                              className={`header-sections-grid-item reading-unit-dropdown-item is-compact ${isSelected ? 'is-active' : ''}`}
                              onClick={() => {
                                onSelectUnit(item.unitId, item.subTab, item.filterType);
                                setDropdownOpen(false);
                                playTabSwitch();
                              }}
                            >
                              <span className="header-sections-item-main reading-unit-item-main">
                                <span className="header-sections-item-title">
                                  {item.shortTitle}
                                </span>
                              </span>

                              {isSelected && (
                                <Check
                                  className="header-sections-item-check"
                                  aria-label="القسم الحالي"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ReadingUnitsDropdown;
