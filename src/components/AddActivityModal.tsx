import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Calendar as CalendarIcon,
  Clock,
  Loader2,
  Plus,
  ChevronDown,
  Check,
} from "lucide-react";
import {
  activityService,
  ACTIVITY_TYPES,
  type ActivityType,
} from "../services/activityService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { isPropertyRecord, type Lead } from "../services/leadsService";
import {
  ContactTagsPicker,
  PropertyTagsPicker,
  StaffSingleSelectPicker,
  getContactDisplayName,
  getContactPhone,
  getPropertyDisplayCode,
  getStaffDisplayCode,
  type SelectedContactItem,
  type SelectedPropertyItem,
  type SelectedStaffItem,
} from "./EntityTagPickers";
import { resolveContactDisplayCode } from "../utils/entityIdFormat";
import { normalizeRoText } from "../utils/olxFilterUtils";
import {
  MANDATORY_CALENDAR_REMINDER_LABEL,
  getDefaultActivityReminders,
} from "../core/notifications/cfg_notifications";
import toast from "react-hot-toast";

interface AddActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPropertyId?: string;
  defaultClientId?: string;
  defaultClientName?: string;
  defaultClientPhone?: string;
  defaultDate?: string;
  defaultHour?: string;
  contacts?: Contact[];
  properties?: Lead[];
  staffMembers?: StaffMember[];
  currentUser?: {
    uid?: string;
    email?: string;
    displayName?: string;
  } | null;
}

const DEFAULT_ACTIVITY_TYPE: ActivityType = ACTIVITY_TYPES[0];

const FULL_DAY_TIME_SLOTS: string[] = Array.from({ length: 48 }, (_, idx) => {
  const h = Math.floor(idx / 2)
    .toString()
    .padStart(2, "0");
  const m = idx % 2 === 0 ? "00" : "30";
  return `${h}:${m}`;
});

function getCurrentHalfHourSlot(): string {
  const now = new Date();
  const h = now.getHours().toString().padStart(2, "0");
  const m = now.getMinutes() >= 30 ? "30" : "00";
  return `${h}:${m}`;
}

function isAgentStaffMember(member: StaffMember): boolean {
  if (String(member.status || "").toLowerCase() === "inactiv") return false;
  if (!(member.name || "").trim()) return false;
  const roleNorm = normalizeRoText(member.role || "");
  if (!roleNorm) return true;
  return roleNorm.includes("agent") || roleNorm.includes("broker");
}

function resolveCurrentUserAsAgent(
  currentUser: AddActivityModalProps["currentUser"],
  agentStaff: StaffMember[],
  allActiveStaff: StaffMember[]
): SelectedStaffItem | null {
  if (!currentUser) return null;
  const uid = (currentUser.uid || "").trim();
  const email = (currentUser.email || "").trim().toLowerCase();
  const name = (currentUser.displayName || "").trim().toLowerCase();

  const findInList = (list: StaffMember[]): SelectedStaffItem | null => {
    const idx = list.findIndex((m) => {
      const mEmail = (m.email || "").trim().toLowerCase();
      const mName = (m.name || "").trim().toLowerCase();
      return (
        (Boolean(uid) && Boolean(m.userId) && m.userId === uid) ||
        (Boolean(email) && Boolean(mEmail) && mEmail === email) ||
        (Boolean(name) && Boolean(mName) && mName === name)
      );
    });
    if (idx < 0) return null;
    const m = list[idx];
    return {
      id: m.id || "",
      code: getStaffDisplayCode(m, idx),
      name: (m.name || currentUser.displayName || currentUser.email || "Agent").trim(),
      role: m.role,
      phone: m.phone,
      email: m.email || currentUser.email,
    };
  };

  const matchedAgent = findInList(agentStaff) || findInList(allActiveStaff);
  if (matchedAgent) return matchedAgent;

  const fallbackName = (currentUser.displayName || currentUser.email || "").trim();
  if (!fallbackName) return null;
  return {
    id: currentUser.uid || "",
    code: "",
    name: fallbackName,
    email: currentUser.email || "",
  };
}

const FIELD_LABEL_CLASS =
  "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

export const AddActivityModal: React.FC<AddActivityModalProps> = ({
  isOpen,
  onClose,
  defaultPropertyId = "",
  defaultClientId = "",
  defaultClientName = "",
  defaultDate = "",
  defaultHour = "",
  contacts = [],
  properties = [],
  staffMembers = [],
  currentUser = null,
}) => {
  const [type, setType] = useState<ActivityType>(DEFAULT_ACTIVITY_TYPE);
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const typePickerRef = useRef<HTMLDivElement>(null);
  const [selectedContacts, setSelectedContacts] = useState<SelectedContactItem[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<SelectedStaffItem | null>(null);
  const [selectedProperties, setSelectedProperties] = useState<SelectedPropertyItem[]>([]);
  const [date, setDate] = useState(() => defaultDate || new Date().toISOString().split("T")[0]);
  const [hour, setHour] = useState(() => defaultHour || getCurrentHalfHourSlot());
  const [isTimeDropdownOpen, setIsTimeDropdownOpen] = useState(false);
  const [currentIntervalSlot, setCurrentIntervalSlot] = useState<string>(() =>
    getCurrentHalfHourSlot()
  );
  const timePickerRef = useRef<HTMLDivElement>(null);
  const currentTimeSlotRef = useRef<HTMLButtonElement | null>(null);
  const [enableCustomReminder, setEnableCustomReminder] = useState(false);
  const [customReminderDate, setCustomReminderDate] = useState("");
  const [customReminderHour, setCustomReminderHour] = useState("09:00");
  const [customReminderMessage, setCustomReminderMessage] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeStaff = useMemo(
    () =>
      staffMembers.filter(
        (m) => String(m.status || "").toLowerCase() !== "inactiv" && Boolean((m.name || "").trim())
      ),
    [staffMembers]
  );

  const agentStaff = useMemo(() => {
    const filtered = activeStaff.filter(isAgentStaffMember);
    return filtered.length > 0 ? filtered : activeStaff;
  }, [activeStaff]);

  const onlyProperties = useMemo(
    () => properties.filter((item) => isPropertyRecord(item)),
    [properties]
  );

  const defaultAgent = useMemo(
    () => resolveCurrentUserAsAgent(currentUser, agentStaff, activeStaff),
    [currentUser, agentStaff, activeStaff]
  );

  useEffect(() => {
    if (!isOpen) return;

    const liveSlot = getCurrentHalfHourSlot();
    setCurrentIntervalSlot(liveSlot);
    setIsTypeDropdownOpen(false);
    setIsTimeDropdownOpen(false);
    setType(DEFAULT_ACTIVITY_TYPE);
    setEnableCustomReminder(false);
    setCustomReminderDate(defaultDate || new Date().toISOString().split("T")[0]);
    setCustomReminderHour("09:00");
    setCustomReminderMessage("");
    setDate(defaultDate || new Date().toISOString().split("T")[0]);
    setHour(defaultHour || liveSlot);
    setSelectedAgent(defaultAgent);

    // Pre-populate matching contact if opened from a contact/lead context
    if (defaultClientId || defaultClientName) {
      const targetId = defaultClientId.trim();
      const targetNameNorm = normalizeRoText(defaultClientName);
      const matchedIdx = contacts.findIndex((c) => {
        if (targetId && (c.id === targetId || c.contactId === targetId)) return true;
        if (targetNameNorm && normalizeRoText(getContactDisplayName(c)) === targetNameNorm) {
          return true;
        }
        return false;
      });
      if (matchedIdx >= 0) {
        const c = contacts[matchedIdx];
        setSelectedContacts([
          {
            id: c.id || "",
            code: resolveContactDisplayCode(c.contactId, matchedIdx),
            name: getContactDisplayName(c),
            phone: getContactPhone(c),
          },
        ]);
      } else {
        setSelectedContacts([]);
      }
    } else {
      setSelectedContacts([]);
    }

    // Pre-populate matching property if opened from a property context
    if (defaultPropertyId) {
      const targetProp = defaultPropertyId.trim().toLowerCase();
      const matchedIdx = onlyProperties.findIndex(
        (p) =>
          (p.id || "").trim().toLowerCase() === targetProp ||
          (p.propertyId || "").trim().toLowerCase() === targetProp
      );
      if (matchedIdx >= 0) {
        const p = onlyProperties[matchedIdx];
        const code = getPropertyDisplayCode(p, matchedIdx);
        setSelectedProperties([
          {
            id: p.id || "",
            code,
            title: (p.title || `Proprietate #${code}`).trim(),
            zone: p.zone,
            price: p.price,
          },
        ]);
      } else {
        setSelectedProperties([]);
      }
    } else {
      setSelectedProperties([]);
    }
  }, [
    isOpen,
    defaultDate,
    defaultHour,
    defaultPropertyId,
    defaultClientId,
    defaultClientName,
    defaultAgent,
    contacts,
    onlyProperties,
  ]);

  useEffect(() => {
    if (!isTypeDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (typePickerRef.current && !typePickerRef.current.contains(e.target as Node)) {
        setIsTypeDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsTypeDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTypeDropdownOpen]);

  useEffect(() => {
    if (!isTimeDropdownOpen) return;
    setCurrentIntervalSlot(getCurrentHalfHourSlot());
    const frame = requestAnimationFrame(() => {
      currentTimeSlotRef.current?.scrollIntoView({ behavior: "auto", block: "center" });
    });
    const handleOutsideClick = (e: MouseEvent) => {
      if (timePickerRef.current && !timePickerRef.current.contains(e.target as Node)) {
        setIsTimeDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsTimeDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTimeDropdownOpen]);

  const handleSelectActivityType = (nextType: ActivityType) => {
    setType(nextType);
    setIsTypeDropdownOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedContacts.length === 0) {
      toast.error("Selectează cel puțin un contact.");
      return;
    }

    if (!selectedAgent || !(selectedAgent.name || selectedAgent.code).trim()) {
      toast.error("Agentul este obligatoriu.");
      return;
    }

    if (!date || !hour) {
      toast.error("Data și ora sunt obligatorii.");
      return;
    }

    const matchedStaff = selectedAgent
      ? activeStaff.find(
          (m) =>
            (selectedAgent.id && (m.id === selectedAgent.id || m.staffId === selectedAgent.id)) ||
            (selectedAgent.code &&
              (m.staffId === selectedAgent.code || m.personalId === selectedAgent.code)) ||
            (selectedAgent.email &&
              m.email &&
              m.email.trim().toLowerCase() === selectedAgent.email.trim().toLowerCase()) ||
            (selectedAgent.name &&
              m.name.trim().toLowerCase() === selectedAgent.name.trim().toLowerCase())
        )
      : undefined;

    const assignedUserId =
      matchedStaff?.userId ||
      (!selectedAgent ||
      (currentUser?.email &&
        selectedAgent.email &&
        selectedAgent.email.trim().toLowerCase() === currentUser.email.trim().toLowerCase()) ||
      (currentUser?.displayName &&
        selectedAgent.name.trim().toLowerCase() === currentUser.displayName.trim().toLowerCase())
        ? currentUser?.uid
        : undefined);

    const primaryContact = selectedContacts[0];
    const joinedNames = selectedContacts
      .map((c) => c.name.trim())
      .filter(Boolean)
      .join(", ");
    const joinedPhones = selectedContacts
      .map((c) => (c.phone || "").trim())
      .filter(Boolean)
      .join(", ");
    const contactIds = selectedContacts.map((c) => c.id).filter(Boolean);

    const primaryProperty = selectedProperties[0];
    const propertyIds = selectedProperties
      .map((p) => (p.code || p.id || "").trim())
      .filter(Boolean);

    const customReminderAt =
      enableCustomReminder && customReminderDate && customReminderHour && customReminderMessage.trim()
        ? `${customReminderDate}T${customReminderHour}:00`
        : undefined;

    setIsSubmitting(true);
    try {
      await activityService.addActivity({
        type,
        propertyId: (primaryProperty?.code || primaryProperty?.id || "").trim() || undefined,
        propertyIds: propertyIds.length > 0 ? propertyIds : undefined,
        clientId: primaryContact?.id || defaultClientId || undefined,
        clientIds: contactIds.length > 0 ? contactIds : undefined,
        clientName: joinedNames,
        clientPhone: joinedPhones || undefined,
        contacts: selectedContacts,
        staffId:
          matchedStaff?.staffId ||
          matchedStaff?.id ||
          selectedAgent?.code ||
          selectedAgent?.id ||
          undefined,
        staffName: (matchedStaff?.name || selectedAgent?.name || "").trim() || undefined,
        assignedUserId: assignedUserId || undefined,
        createdByUid: currentUser?.uid || undefined,
        createdByName: currentUser?.displayName || currentUser?.email || undefined,
        reminders: getDefaultActivityReminders(type),
        customReminderAt,
        customReminderMessage: customReminderAt ? customReminderMessage.trim() : undefined,
        date,
        hour,
        notes: notes.trim() || undefined,
        status: "Programată",
      });

      toast.success("Activitatea a fost înregistrată cu succes!");
      setSelectedContacts([]);
      setSelectedProperties([]);
      setSelectedAgent(defaultAgent);
      setNotes("");
      setType(DEFAULT_ACTIVITY_TYPE);
      setEnableCustomReminder(false);
      setCustomReminderMessage("");
      onClose();
    } catch (error) {
      console.error(error);
      toast.error("Eroare la adăugarea activității.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matching ProfileDrawer look & feel on mobile) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
          >
            {/* Header */}
            <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <CalendarIcon size={14} />
                </span>
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Adaugă Activitate Nouă
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                title="Închide meniul"
                aria-label="Închide meniul"
              >
                <X size={15} />
              </button>
            </div>

            {/* Form Body + Sticky Footer */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto custom-scrollbar p-5">
                <fieldset disabled={isSubmitting} className="border-0 p-0 m-0 min-w-0 space-y-3.5">
                  {/* Tip Activitate (single-select dropdown) */}
                  <div ref={typePickerRef} className="relative">
                    <label className={FIELD_LABEL_CLASS}>Tip Activitate *</label>
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={isTypeDropdownOpen}
                      onClick={() => setIsTypeDropdownOpen((prev) => !prev)}
                      className="w-full h-[44px] sm:h-8 px-2.5 flex items-center justify-between text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white text-gray-900 cursor-pointer"
                    >
                      <span className="truncate">{type}</span>
                      <ChevronDown
                        size={13}
                        className={`text-gray-400 shrink-0 transition-transform duration-150 ${
                          isTypeDropdownOpen ? "rotate-180 text-brand-navy" : ""
                        }`}
                      />
                    </button>

                    {isTypeDropdownOpen && (
                      <div
                        role="listbox"
                        aria-label="Selectează tipul activității"
                        className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto custom-scrollbar bg-white border border-gray-200 rounded-md shadow-lg py-1 z-50"
                      >
                        {ACTIVITY_TYPES.map((t) => {
                          const isSelected = type === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => handleSelectActivityType(t)}
                              className={`w-full px-3 py-1.5 text-left text-[13px] sm:text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-brand-navy text-white font-semibold"
                                  : "text-gray-700 hover:bg-gray-100/70 hover:text-brand-navy font-normal"
                              }`}
                            >
                              <span className="truncate">{t}</span>
                              {isSelected && <Check size={12} className="text-brand-gold shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Contact (multiple with tags — same as Adaugă Lead) */}
                  <ContactTagsPicker
                    label="Contact *"
                    contacts={contacts}
                    selected={selectedContacts}
                    onChange={setSelectedContacts}
                    disabled={isSubmitting}
                    allowInlineEdit
                    singleColumn
                    labelClassName={FIELD_LABEL_CLASS}
                  />

                  {/* Agent (search & tag field — only agents, current agent selected by default) */}
                  <StaffSingleSelectPicker
                    label="Agent *"
                    staffMembers={agentStaff}
                    value={selectedAgent}
                    onChange={setSelectedAgent}
                    disabled={isSubmitting}
                    labelClassName={FIELD_LABEL_CLASS}
                  />

                  {/* Proprietate (search & tag field — only properties) */}
                  <PropertyTagsPicker
                    label="Proprietate"
                    properties={onlyProperties}
                    selected={selectedProperties}
                    onChange={setSelectedProperties}
                    disabled={isSubmitting}
                    labelClassName={FIELD_LABEL_CLASS}
                  />

                  {/* Data */}
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Data *</label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white text-gray-900"
                    />
                  </div>

                  {/* Ora (full 24h, auto-centered on current interval) */}
                  <div ref={timePickerRef} className="relative">
                    <label className={FIELD_LABEL_CLASS}>Ora *</label>
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={isTimeDropdownOpen}
                      onClick={() => setIsTimeDropdownOpen((prev) => !prev)}
                      className="w-full h-[44px] sm:h-8 px-2.5 flex items-center justify-between text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white text-gray-900 cursor-pointer tabular-nums"
                    >
                      <span className="flex items-center gap-2">
                        <Clock size={13} className="text-gray-400 shrink-0" />
                        <span>{hour}</span>
                      </span>
                      <ChevronDown
                        size={13}
                        className={`text-gray-400 transition-transform duration-150 ${
                          isTimeDropdownOpen ? "rotate-180 text-brand-navy" : ""
                        }`}
                      />
                    </button>

                    {isTimeDropdownOpen && (
                      <div
                        role="listbox"
                        aria-label="Selectează ora activității"
                        className="absolute left-0 right-0 mt-1 max-h-52 overflow-y-auto custom-scrollbar bg-white border border-gray-200 rounded-md shadow-lg py-1 z-50"
                      >
                        {FULL_DAY_TIME_SLOTS.map((slot) => {
                          const isSelected = hour === slot;
                          const isCurrentInterval = slot === currentIntervalSlot;
                          return (
                            <button
                              key={slot}
                              ref={isCurrentInterval ? currentTimeSlotRef : undefined}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setHour(slot);
                                setIsTimeDropdownOpen(false);
                              }}
                              className={`w-full px-3 py-1.5 text-left text-[13px] sm:text-xs tabular-nums flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-brand-navy text-white font-semibold"
                                  : isCurrentInterval
                                    ? "bg-gray-100/70 text-brand-navy font-semibold"
                                    : "text-gray-700 hover:bg-gray-100/70 hover:text-brand-navy font-normal"
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <span>{slot}</span>
                                {isCurrentInterval && (
                                  <span
                                    className={`text-[12px] sm:text-[10px] font-medium ${
                                      isSelected ? "text-brand-gold" : "text-gray-500"
                                    }`}
                                  >
                                    Acum
                                  </span>
                                )}
                              </span>
                              {isSelected && <Check size={12} className="text-brand-gold shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Reamintiri Calendar: obligatorie (1h înainte) + opțională personalizată */}
                  <div className="space-y-2 rounded-md border border-gray-200 bg-gray-50/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 select-none">
                        Reamintiri Calendar
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[12px] sm:text-[10px] font-semibold text-amber-800">
                        {MANDATORY_CALENDAR_REMINDER_LABEL}
                      </span>
                    </div>

                    <label className="flex items-center gap-2 text-[14px] sm:text-[11.5px] font-medium text-gray-700 cursor-pointer select-none pt-0.5">
                      <input
                        type="checkbox"
                        checked={enableCustomReminder}
                        onChange={(e) => setEnableCustomReminder(e.target.checked)}
                        className="rounded border-gray-300 text-brand-navy focus:ring-brand-gold"
                      />
                      <span>Adaugă reamintire personalizată</span>
                    </label>

                    {enableCustomReminder && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[12px] sm:text-[10px] font-semibold text-gray-500 mb-0.5">
                              Data reamintirii
                            </label>
                            <input
                              type="date"
                              value={customReminderDate}
                              onChange={(e) => setCustomReminderDate(e.target.value)}
                              className="w-full h-[44px] sm:h-8 px-2 text-[13px] sm:text-xs border border-gray-200 rounded-md bg-white text-gray-900 focus:outline-none focus:border-brand-gold"
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] sm:text-[10px] font-semibold text-gray-500 mb-0.5">
                              Ora reamintirii
                            </label>
                            <input
                              type="time"
                              value={customReminderHour}
                              onChange={(e) => setCustomReminderHour(e.target.value)}
                              className="w-full h-[44px] sm:h-8 px-2 text-[13px] sm:text-xs border border-gray-200 rounded-md bg-white text-gray-900 focus:outline-none focus:border-brand-gold"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[12px] sm:text-[10px] font-semibold text-gray-500 mb-0.5">
                            Mesaj reamintire personalizată
                          </label>
                          <input
                            type="text"
                            value={customReminderMessage}
                            onChange={(e) => setCustomReminderMessage(e.target.value)}
                            placeholder="Ex: Mâine nu uita să suni înainte de vizionare proprietarul."
                            maxLength={240}
                            className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs border border-gray-200 rounded-md bg-white text-gray-900 focus:outline-none focus:border-brand-gold"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Observații / Detalii */}
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Observații / Detalii</label>
                    <textarea
                      rows={3}
                      placeholder="Detalii activitate, instrucțiuni de acces..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full p-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white text-gray-900 resize-none"
                    />
                  </div>
                </fieldset>
              </div>

              {/* Footer pinned at base (same look & feel as Adaugă Lead) */}
              <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                      <span>Se salvează...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={14} className="text-brand-gold" />
                      <span>Adaugă Activitate</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
