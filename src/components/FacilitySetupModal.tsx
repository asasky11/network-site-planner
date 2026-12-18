import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building,
  Building2,
  CheckCircle2,
  Copy,
  DoorOpen,
  FilePlus2,
  FileText,
  GripHorizontal,
  Layers,
  LayoutGrid,
  LogOut,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  floorDisplayName,
  FloorRoomsPlanInput,
  SubFacilityPlanInput,
  usePlannerStore,
  userHasPermission,
} from '../store/usePlannerStore';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { FacilityType, FloorCreationMethod } from '../types/network';
import {
  applyEditedCodeSequenceReorder,
  reorderBuildingsBySequenceNumber,
} from '../utils/buildingSequence';

const FACILITY_TYPES: FacilityType[] = [
  'مقر إداري',
  'مبنى حكومي',
  'مستشفى / مركز صحي',
  'منشأة تعليمية',
  'مستودع / مصنع',
  'مركز تجاري',
  'أخرى',
];

function createDefaultFloorPlans(floorsCount: number): FloorRoomsPlanInput[] {
  return Array.from({ length: floorsCount }, (_, i) => ({
    floorNumber: i + 1,
    roomsCount: 4,
    desksCount: 0,
  }));
}

function createSubFacilityDraft(index: number, floorsCount = 2): SubFacilityPlanInput {
  return {
    name: index === 0 ? 'المرفق الرئيسي (مبنى 1)' : `المرفق التابع ${index + 1}`,
    code: `B${index + 1}`,
    floorsCount,
    floorPlans: createDefaultFloorPlans(floorsCount),
  };
}

function resizeSubFacilitiesList(
  prev: SubFacilityPlanInput[],
  targetCount: number
): SubFacilityPlanInput[] {
  const clamped = Math.max(1, Math.min(25, Math.round(targetCount || 1)));
  const next: SubFacilityPlanInput[] = [];
  for (let i = 0; i < clamped; i += 1) {
    next.push(prev[i] ?? createSubFacilityDraft(i, 2));
  }
  return next;
}

function syncFloorsForSubFacility(
  sub: SubFacilityPlanInput,
  floorsCount: number
): SubFacilityPlanInput {
  const clamped = Math.max(1, Math.min(30, Math.round(floorsCount || 1)));
  const nextPlans: FloorRoomsPlanInput[] = [];
  for (let f = 1; f <= clamped; f += 1) {
    const existing = sub.floorPlans.find((p) => p.floorNumber === f);
    nextPlans.push(existing ?? { floorNumber: f, roomsCount: 4, desksCount: 0 });
  }
  return { ...sub, floorsCount: clamped, floorPlans: nextPlans };
}

export const FacilitySetupModal: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const authChecked = usePlannerStore((s) => s.authChecked);
  const workspaceReady = usePlannerStore((s) => s.workspaceReady);
  const logoutUser = usePlannerStore((s) => s.logoutUser);
  const hasCompletedSetup = usePlannerStore((s) => s.hasCompletedSetup);
  const isFacilityModalOpen = usePlannerStore((s) => s.isFacilityModalOpen);
  const facilityModalMode = usePlannerStore((s) => s.facilityModalMode);
  const facility = usePlannerStore((s) => s.facility);
  const subFacilitiesStore = usePlannerStore((s) => s.subFacilities);
  const sitesStore = usePlannerStore((s) => s.sites);

  const registerFacilityAndStart = usePlannerStore((s) => s.registerFacilityAndStart);
  const updateFacility = usePlannerStore((s) => s.updateFacility);
  const reorderSubFacilities = usePlannerStore((s) => s.reorderSubFacilities);
  const deleteSubFacility = usePlannerStore((s) => s.deleteSubFacility);
  const deleteSite = usePlannerStore((s) => s.deleteSite);
  const closeFacilityModal = usePlannerStore((s) => s.closeFacilityModal);
  const resetDemoWorkspace = usePlannerStore((s) => s.resetDemoWorkspace);

  const isOnboarding = !hasCompletedSetup;
  const isVisible = isOnboarding || isFacilityModalOpen;
  const isEditMode = !isOnboarding && facilityModalMode === 'edit';
  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-facility',
    activeKey: isVisible,
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Entity / Parent Facility Metadata
  const [organizationName, setOrganizationName] = useState('');
  const [facilityName, setFacilityName] = useState('');
  const [siteCode, setSiteCode] = useState('HQ');
  const [facilityType, setFacilityType] = useState<FacilityType>('مقر إداري');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [contactEngineer, setContactEngineer] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  // Step 2 & 3: Affiliated Sub-Facilities + Floors + Rooms/Desks + Drawing Method
  const [subFacilities, setSubFacilities] = useState<SubFacilityPlanInput[]>([
    createSubFacilityDraft(0, 2),
  ]);
  const [selectedSubIdx, setSelectedSubIdx] = useState(0);
  const [creationMethod, setCreationMethod] = useState<FloorCreationMethod>('blank');
  const [includeSampleFloorplan, setIncludeSampleFloorplan] = useState(false);
  const [includeCorridorOnFloors, setIncludeCorridorOnFloors] = useState(true);
  const [confirmDeleteSubKey, setConfirmDeleteSubKey] = useState<string | null>(null);
  const [confirmDeleteFloorId, setConfirmDeleteFloorId] = useState<string | null>(null);
  const [deletedBuildingNotice, setDeletedBuildingNotice] = useState<string | null>(null);

  const wasVisibleRef = useRef(false);
  const prevEditModeRef = useRef(isEditMode);

  useEffect(() => {
    if (!isVisible) {
      wasVisibleRef.current = false;
      setConfirmDeleteSubKey(null);
      setDeletedBuildingNotice(null);
      return;
    }
    const justOpened = !wasVisibleRef.current || prevEditModeRef.current !== isEditMode;
    if (!justOpened) return;
    wasVisibleRef.current = true;
    prevEditModeRef.current = isEditMode;

    setStep(1);
    setSelectedSubIdx(0);
    setConfirmDeleteSubKey(null);
    setDeletedBuildingNotice(null);
    if (isEditMode) {
      setOrganizationName(facility.organizationName);
      setFacilityName(facility.facilityName);
      setSiteCode(facility.siteCode);
      setFacilityType(facility.facilityType);
      setCity(facility.city);
      setAddress(facility.address);
      setContactEngineer(facility.contactEngineer);
      setContactPhone(facility.contactPhone);
      setReferenceNumber(facility.referenceNumber);
      setNotes(facility.notes);
      setCreationMethod(facility.creationMethod);

      const loadedSubs: SubFacilityPlanInput[] =
        subFacilitiesStore.length > 0
          ? subFacilitiesStore.map((sub) => {
              const subSites = sitesStore.filter((s) => s.subFacilityId === sub.id);
              const fCount = Math.max(1, subSites.length || sub.floorsCount || 1);
              return {
                id: sub.id,
                name: sub.name,
                code: sub.code,
                floorsCount: fCount,
                floorPlans: Array.from({ length: fCount }, (_, i) => ({
                  floorNumber: i + 1,
                  roomsCount: subSites[i]?.plannedRoomsCount ?? 4,
                  desksCount: 0,
                })),
              };
            })
          : [createSubFacilityDraft(0, Math.max(1, sitesStore.length))];
      setSubFacilities(loadedSubs);
    } else {
      setOrganizationName('');
      setFacilityName('');
      setSiteCode('HQ');
      setFacilityType('مقر إداري');
      setCity('');
      setAddress('');
      setContactEngineer('');
      setContactPhone('');
      setReferenceNumber('');
      setNotes('');
      setSubFacilities([createSubFacilityDraft(0, 2)]);
      setCreationMethod('blank');
      setIncludeSampleFloorplan(false);
      setIncludeCorridorOnFloors(true);
    }
  }, [facility, isEditMode, isVisible, sitesStore, subFacilitiesStore]);

  if (!authChecked || !currentUser || !workspaceReady || !isVisible) return null;

  const canCreateFacility = userHasPermission(currentUser, 'facility:create');
  if (isOnboarding && !canCreateFacility) {
    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100 p-4 text-black"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-700 text-white">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-extrabold text-black">
            لا توجد منشأة مسجلة في قاعدة البيانات بعد
          </h2>
          <p className="text-xs leading-relaxed text-neutral-800">
            حسابك الحالي (<span className="font-bold">{currentUser.fullName}</span>) يحمل دور{' '}
            <span className="font-mono-tech font-bold">user</span> ولا يملك صلاحية تسجيل منشأة أو
            كيان جديد. يرجى تسجيل الدخول بحساب <span className="font-mono-tech font-bold">admin</span>{' '}
            لإنشاء المنشأة والمرافق أولاً.
          </p>
          <button
            type="button"
            onClick={() => void logoutUser()}
            className="w-full rounded-xl bg-sky-700 py-2.5 text-xs font-bold text-white hover:bg-sky-800 transition cursor-pointer"
          >
            تسجيل الخروج والتبديل لحساب مدير النظام (Admin)
          </button>
        </div>
      </div>
    );
  }

  const facilitiesCount = subFacilities.length;
  const activeSub = subFacilities[selectedSubIdx] ?? subFacilities[0];

  const handleFacilitiesCountChange = (count: number) => {
    setSubFacilities((prev) => resizeSubFacilitiesList(prev, count));
    setSelectedSubIdx((prevIdx) => Math.min(prevIdx, Math.max(0, count - 1)));
    setConfirmDeleteSubKey(null);
  };

  const handleAddSubFacilityDraft = () => {
    setSubFacilities((prev) => {
      if (prev.length >= 25) return prev;
      return [...prev, createSubFacilityDraft(prev.length, 2)];
    });
    setConfirmDeleteSubKey(null);
  };

  const persistSequenceInEditMode = (nextList: SubFacilityPlanInput[]) => {
    if (!isEditMode) return;
    const storeIds = new Set(subFacilitiesStore.map((s) => s.id));
    const orderedExistingIds = nextList
      .map((s) => s.id)
      .filter((id): id is string => Boolean(id && storeIds.has(id)));
    if (orderedExistingIds.length >= 2) {
      reorderSubFacilities(orderedExistingIds, {
        syncDefaultCodes: true,
        syncSlotPositions: true,
      });
      const seqLabel = nextList.map((s) => s.code).join(' - ');
      setDeletedBuildingNotice(
        `تم حفظ الترتيب التسلسلي للمباني ومواقعها تلقائياً (${seqLabel}).`
      );
    }
  };

  const handleMoveSubFacilityToNumber = (idx: number, targetNumber1Based: number) => {
    if (subFacilities.length <= 1) return;
    const clampedTarget = Math.max(1, Math.min(subFacilities.length, Math.round(targetNumber1Based)));
    if (clampedTarget === idx + 1) return;
    const next = reorderBuildingsBySequenceNumber(subFacilities, idx, clampedTarget, true);
    setSubFacilities(next);
    setConfirmDeleteSubKey(null);
    persistSequenceInEditMode(next);
  };

  const handleMoveSubFacilityOrder = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= subFacilities.length) return;
    handleMoveSubFacilityToNumber(idx, nextIdx + 1);
  };

  const handleCommitSubFacilityCode = (idx: number, rawCode: string) => {
    const result = applyEditedCodeSequenceReorder(subFacilities, idx, rawCode);
    const changed = result.items.some(
      (item, i) => item.id !== subFacilities[i]?.id || item.code !== subFacilities[i]?.code
    );
    if (!changed) return;
    setSubFacilities(result.items);
    setConfirmDeleteSubKey(null);
    if (result.didReorder) {
      persistSequenceInEditMode(result.items);
    }
  };

  const handleDeleteSubFacilityAt = (idx: number) => {
    if (subFacilities.length <= 1) return;
    const target = subFacilities[idx];
    if (!target) return;

    const existsInStore = Boolean(
      isEditMode && target.id && subFacilitiesStore.some((s) => s.id === target.id)
    );
    if (existsInStore && target.id) {
      deleteSubFacility(target.id);
    }

    setSubFacilities((prev) => prev.filter((_, i) => i !== idx));
    setSelectedSubIdx((prevIdx) =>
      Math.min(prevIdx, Math.max(0, subFacilities.length - 2))
    );
    setConfirmDeleteSubKey(null);
    setConfirmDeleteFloorId(null);
    setDeletedBuildingNotice(`تم حذف المبنى «${target.name || `مبنى ${idx + 1}`}» من الكيان بنجاح.`);
  };

  const handleDeleteFloorInEditMode = (subIdx: number, floorId: string, floorName: string) => {
    const deleted = deleteSite(floorId);
    if (!deleted) return;
    setSubFacilities((prev) =>
      prev.map((sub, i) =>
        i === subIdx
          ? syncFloorsForSubFacility(sub, Math.max(1, sub.floorsCount - 1))
          : sub
      )
    );
    setConfirmDeleteFloorId(null);
    setDeletedBuildingNotice(`تم حذف الدور «${floorName}» من المبنى وإعادة الترقيم تلقائياً.`);
  };

  const updateSubFacilityField = (
    idx: number,
    patch: Partial<Pick<SubFacilityPlanInput, 'name' | 'code'>>
  ) => {
    setSubFacilities((prev) =>
      prev.map((sub, i) => (i === idx ? { ...sub, ...patch } : sub))
    );
  };

  const updateSubFacilityFloorsCount = (idx: number, floorsCount: number) => {
    setSubFacilities((prev) =>
      prev.map((sub, i) => (i === idx ? syncFloorsForSubFacility(sub, floorsCount) : sub))
    );
  };

  const cloneFirstFacilitySpecsToAll = () => {
    const first = subFacilities[0];
    if (!first) return;
    setSubFacilities((prev) =>
      prev.map((sub, i) =>
        i === 0
          ? sub
          : {
              ...sub,
              floorsCount: first.floorsCount,
              floorPlans: first.floorPlans.map((fp) => ({ ...fp })),
            }
      )
    );
  };

  const updateFloorPlanCount = (
    subIdx: number,
    floorNumber: number,
    field: 'roomsCount' | 'desksCount',
    value: number
  ) => {
    const maxAllowed = field === 'desksCount' ? 150 : 30;
    const safeVal = Math.max(0, Math.min(maxAllowed, Math.round(value || 0)));
    setSubFacilities((prev) =>
      prev.map((sub, i) =>
        i !== subIdx
          ? sub
          : {
              ...sub,
              floorPlans: sub.floorPlans.map((p) =>
                p.floorNumber === floorNumber ? { ...p, [field]: safeVal } : p
              ),
            }
      )
    );
  };

  const applyFirstFloorToCurrentSub = (subIdx: number) => {
    const target = subFacilities[subIdx];
    const first = target?.floorPlans[0];
    if (!first) return;
    setSubFacilities((prev) =>
      prev.map((sub, i) =>
        i !== subIdx
          ? sub
          : {
              ...sub,
              floorPlans: sub.floorPlans.map((p) => ({
                ...p,
                roomsCount: first.roomsCount,
                desksCount: first.desksCount,
              })),
            }
      )
    );
  };

  const cloneActiveSubDistributionToAll = () => {
    const source = activeSub;
    if (!source) return;
    setSubFacilities((prev) =>
      prev.map((sub, i) =>
        i === selectedSubIdx
          ? sub
          : {
              ...sub,
              floorsCount: source.floorsCount,
              floorPlans: source.floorPlans.map((fp) => ({ ...fp })),
            }
      )
    );
  };

  const totalFloorsAll = subFacilities.reduce((acc, s) => acc + s.floorsCount, 0);
  const totalRoomsAll = subFacilities.reduce(
    (acc, s) => acc + s.floorPlans.reduce((fa, fp) => fa + fp.roomsCount, 0),
    0
  );

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationName.trim() || !facilityName.trim()) return;
    if (isEditMode) {
      updateFacility(
        {
          organizationName: organizationName.trim(),
          facilityName: facilityName.trim(),
          siteCode: (siteCode.trim() || 'HQ').toUpperCase(),
          facilityType,
          city: city.trim(),
          address: address.trim(),
          contactEngineer: contactEngineer.trim(),
          contactPhone: contactPhone.trim(),
          referenceNumber: referenceNumber.trim(),
          notes: notes.trim(),
        },
        subFacilities.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          floorsCount: s.floorsCount,
        }))
      );
    } else {
      setStep(2);
    }
  };

  const handleFinalCreate = () => {
    registerFacilityAndStart({
      organizationName,
      facilityName,
      siteCode,
      facilityType,
      city,
      address,
      contactEngineer,
      contactPhone,
      referenceNumber,
      notes,
      creationMethod,
      subFacilities,
      includeSampleFloorplanOnFirstFloor:
        creationMethod === 'autoLayout' ? includeSampleFloorplan : false,
      includeCorridorOnFloors:
        creationMethod === 'autoLayout' ? includeCorridorOnFloors : false,
    });
  };

  return (
    <div
      dir="rtl"
      className={`fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 text-black ${
        isOnboarding ? 'bg-slate-100' : 'bg-slate-900/50 backdrop-blur-xs'
      }`}
    >
      <div
        ref={!isOnboarding ? windowRef : undefined}
        style={!isOnboarding ? windowStyle : undefined}
        className="my-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Formal Header */}
        <div
          {...(!isOnboarding ? dragHandleProps : {})}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            {!isOnboarding && (
              <GripHorizontal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            )}
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-700 text-white shadow-xs">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-black">
                {isEditMode
                  ? 'تحديث بيانات الكيان والمنشأة والمرافق التابعة'
                  : step === 1
                  ? 'الخطوة 1: تسجيل بيانات المنشأة أو الكيان'
                  : step === 2
                  ? 'الخطوة 2: تحديد عدد المرافق التابعة للكيان'
                  : 'الخطوة 3: تحديد غرف المبنى الإداري وطريقة الرسم'}
              </h1>
              <p className="mt-0.5 text-xs text-neutral-800">
                {isEditMode
                  ? 'تعديل بيانات الجهة والكيان وعدد المرافق التابعة والأدوار.'
                  : step === 1
                  ? 'أدخل بيانات الجهة والمنشأة أو الكيان الرئيسية قبل تحديد المرافق التابعة له.'
                  : step === 2
                  ? 'أدخل عدد المرافق / المباني التابعة للكيان وعدد أدوار كل مرفق.'
                  : 'حدد على كم غرفة يحتوي كل دور في المبنى الإداري أو المرفق، ثم اختر طريقة بدء الرسم.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isEditMode && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-black">
                <span className={step === 1 ? 'text-sky-700' : 'text-emerald-700'}>
                  1. الكيان
                </span>
                <span>/</span>
                <span
                  className={
                    step === 2
                      ? 'text-sky-700'
                      : step > 2
                      ? 'text-emerald-700'
                      : 'text-neutral-600'
                  }
                >
                  2. المرافق ({facilitiesCount})
                </span>
                <span>/</span>
                <span className={step === 3 ? 'text-sky-700' : 'text-neutral-600'}>
                  3. الغرف والرسم
                </span>
              </div>
            )}

            {isOnboarding && (
              <button
                type="button"
                onClick={resetDemoWorkspace}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black hover:border-sky-600 hover:bg-sky-50 transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-700" />
                <span>فتح نموذج جاهز للتجربة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void logoutUser()}
              title="تسجيل الخروج والعودة لشاشة الدخول"
              className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>تسجيل الخروج</span>
            </button>

            {!isOnboarding && (
              <>
                {isMoved && (
                  <button
                    type="button"
                    onClick={resetPosition}
                    title="استعادة الموضع الافتراضي للنافذة"
                    className="rounded-xl p-2 text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeFacilityModal}
                  className="rounded-xl p-2 text-black hover:bg-slate-200/70 transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* STEP 1 FORM: Entity & Parent Facility Data */}
        {step === 1 && (
          <form onSubmit={handleStep1Submit} className="max-h-[80vh] overflow-y-auto p-6">
            <div className="grid gap-5 md:grid-cols-2">
              {/* Organization & Entity Identity */}
              <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-bold text-black">
                  <Building2 className="h-4 w-4 text-sky-700" />
                  <span>بيانات الجهة والكيان الأساسية</span>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    اسم الجهة / المؤسسة <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="مثال: أمانة المنطقة / شركة الرواد للتقنية"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    اسم المنشأة أو الكيان <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={facilityName}
                    onChange={(e) => setFacilityName(e.target.value)}
                    placeholder="مثال: المجمع الإداري الرئيسي / مقر الوزارة"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      نوع المنشأة / الكيان
                    </label>
                    <select
                      value={facilityType}
                      onChange={(e) => setFacilityType(e.target.value as FacilityType)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold text-black focus:border-sky-600 focus:outline-none"
                    >
                      {FACILITY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      رمز الكيان (للترقيم)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={siteCode}
                      onChange={(e) => setSiteCode(e.target.value.toUpperCase())}
                      placeholder="HQ"
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-black focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-black">
                    رقم المشروع / المرجع الإداري
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="مثال: PRJ-2026-104"
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Location & Contact */}
              <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-bold text-black">
                  <MapPin className="h-4 w-4 text-sky-700" />
                  <span>الموقع الجغرافي والمسؤول الهندسي</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-bold text-black">
                      <span>المدينة / المنطقة</span>
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="مثال: الرياض"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-black">
                      العنوان / الحي
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="الحي والشارع"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-bold text-black">
                      <UserCheck className="h-3.5 w-3.5 text-sky-700" />
                      <span>المهندس المسؤول</span>
                    </label>
                    <input
                      type="text"
                      value={contactEngineer}
                      onChange={(e) => setContactEngineer(e.target.value)}
                      placeholder="اسم مهندس الموقع"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-bold text-black">
                      <Phone className="h-3.5 w-3.5 text-sky-700" />
                      <span>رقم التواصل</span>
                    </label>
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="05xxxxxxxx"
                      className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                {!isEditMode && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs leading-relaxed text-black">
                    <div className="flex items-center gap-1.5 font-bold text-sky-900">
                      <Building className="h-4 w-4 text-sky-700" />
                      <span>هيكل الكيان والمرافق</span>
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-neutral-800">
                      في الخطوة التالية ستحدد <strong>عدد المرافق التابعة للكيان</strong> (المباني أو الإدارات)،
                      وعدد الأدوار داخل كل مرفق.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Edit Mode Only: Manage Affiliated Sub-Facilities inline */}
            {isEditMode && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-black">
                    <Building className="h-4 w-4 text-sky-700" />
                    <span>المباني والمرافق التابعة للكيان ({facilitiesCount})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddSubFacilityDraft}
                      disabled={facilitiesCount >= 25}
                      className="flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة مبنى</span>
                    </button>
                    <label className="text-xs font-bold text-black">عدد المرافق:</label>
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={facilitiesCount}
                      onChange={(e) => handleFacilitiesCountChange(Number(e.target.value))}
                      className="font-mono-tech h-8 w-16 rounded-lg border border-slate-300 bg-white px-2 text-center text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                <p className="text-[11px] font-medium text-neutral-700">
                  تغيير رقم المبنى التسلسلي (مثل <span className="font-mono-tech font-bold">B1 - B2 - B3</span>) أو تعديل ترتيبه ينقل موقعه ويعيد تسلسل المباني ويحفظه تلقائياً حتى عند إغلاق النافذة.
                </p>

                {deletedBuildingNotice && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                      <span>{deletedBuildingNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeletedBuildingNotice(null)}
                      className="rounded-md p-0.5 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      aria-label="إغلاق التنبيه"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {subFacilities.map((sub, idx) => {
                    const rowKey = sub.id ?? `draft-${idx}`;
                    const isConfirmingDelete = confirmDeleteSubKey === rowKey;
                    const canDelete = facilitiesCount > 1;
                    const savedFloors = sub.id
                      ? sitesStore.filter((s) => s.subFacilityId === sub.id)
                      : [];
                    const savedElementsCount = savedFloors.reduce(
                      (acc, fl) => acc + fl.elements.length,
                      0
                    );
                    const savedRoomsCount = savedFloors.reduce(
                      (acc, fl) => acc + fl.rooms.length,
                      0
                    );

                    return (
                      <div
                        key={rowKey}
                        className={`rounded-xl border p-2.5 transition ${
                          isConfirmingDelete
                            ? 'border-rose-400 bg-rose-50/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex shrink-0 items-center gap-0.5">
                            {facilitiesCount > 1 ? (
                              <select
                                aria-label={`الرقم التسلسلي للمبنى ${sub.name}`}
                                title="اختيار الرقم التسلسلي للمبنى ونقل موقعه تلقائياً"
                                value={idx + 1}
                                onChange={(e) =>
                                  handleMoveSubFacilityToNumber(idx, Number(e.target.value))
                                }
                                className="font-mono-tech h-7 rounded-lg border border-sky-300 bg-sky-50 px-1 text-center text-[11px] font-extrabold text-sky-900 focus:border-sky-600 focus:outline-none cursor-pointer"
                              >
                                {subFacilities.map((_, optIdx) => (
                                  <option key={optIdx + 1} value={optIdx + 1}>
                                    #{optIdx + 1}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-mono-tech flex h-7 min-w-7 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 px-1.5 text-[11px] font-extrabold text-sky-900">
                                #{idx + 1}
                              </span>
                            )}
                            {facilitiesCount > 1 && (
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveSubFacilityOrder(idx, -1)}
                                  title="تقديم رقم المبنى"
                                  aria-label={`تقديم رقم ${sub.name}`}
                                  className="rounded p-0.5 text-slate-600 hover:bg-slate-100 hover:text-sky-700 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === facilitiesCount - 1}
                                  onClick={() => handleMoveSubFacilityOrder(idx, 1)}
                                  title="تأخير رقم المبنى"
                                  aria-label={`تأخير رقم ${sub.name}`}
                                  className="rounded p-0.5 text-slate-600 hover:bg-slate-100 hover:text-sky-700 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          <input
                            type="text"
                            value={sub.name}
                            onChange={(e) => updateSubFacilityField(idx, { name: e.target.value })}
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-black focus:bg-white focus:outline-none"
                          />
                          <input
                            type="text"
                            maxLength={6}
                            value={sub.code}
                            title="غيّر رمز/رقم المبنى (مثل B1 أو B2 أو B3) واضغط Enter لنقله وتحديث التسلسل تلقائياً"
                            onChange={(e) =>
                              updateSubFacilityField(idx, { code: e.target.value.toUpperCase() })
                            }
                            onBlur={(e) => handleCommitSubFacilityCode(idx, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCommitSubFacilityCode(idx, e.currentTarget.value);
                              }
                            }}
                            className="font-mono-tech w-14 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-center text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-semibold text-neutral-800">الأدوار:</span>
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={sub.floorsCount}
                              onChange={(e) =>
                                updateSubFacilityFloorsCount(idx, Number(e.target.value))
                              }
                              className="font-mono-tech w-12 rounded-lg border border-slate-300 bg-slate-50 py-1 text-center text-xs font-bold text-black focus:bg-white focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() =>
                              setConfirmDeleteSubKey(isConfirmingDelete ? null : rowKey)
                            }
                            title={
                              canDelete
                                ? `حذف المبنى «${sub.name}» من الكيان`
                                : 'لا يمكن حذف المبنى الوحيد في الكيان'
                            }
                            aria-label={`حذف المبنى ${sub.name}`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                              canDelete
                                ? isConfirmingDelete
                                  ? 'border-rose-600 bg-rose-600 text-white cursor-pointer'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100 cursor-pointer'
                                : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Individual Floors list with instant remove button for accidental extra floors */}
                        {savedFloors.length > 1 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                            <span className="text-[10px] font-bold text-slate-600">الأدوار:</span>
                            {[...savedFloors]
                              .sort((a, b) => (a.floorNumber ?? 1) - (b.floorNumber ?? 1))
                              .map((fl) => {
                                const hasContent =
                                  fl.rooms.length > 0 ||
                                  fl.elements.length > 0 ||
                                  fl.cables.length > 0;
                                const isAskingConfirm = confirmDeleteFloorId === fl.id;
                                return (
                                  <span
                                    key={fl.id}
                                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                      isAskingConfirm
                                        ? 'border-rose-400 bg-rose-50 text-rose-900'
                                        : 'border-slate-200 bg-slate-50 text-slate-800'
                                    }`}
                                  >
                                    <span>{fl.name}</span>
                                    {isAskingConfirm ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDeleteFloorInEditMode(idx, fl.id, fl.name)
                                          }
                                          className="rounded bg-rose-600 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                                        >
                                          تأكيد
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteFloorId(null)}
                                          className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[9.5px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                        >
                                          إلغاء
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        title={`حذف الدور «${fl.name}»`}
                                        aria-label={`حذف الدور ${fl.name}`}
                                        onClick={() => {
                                          if (hasContent) {
                                            setConfirmDeleteFloorId(fl.id);
                                          } else {
                                            handleDeleteFloorInEditMode(idx, fl.id, fl.name);
                                          }
                                        }}
                                        className="rounded p-0.5 text-rose-600 hover:bg-rose-100 hover:text-rose-800 cursor-pointer"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    )}
                                  </span>
                                );
                              })}
                          </div>
                        )}
                        {savedFloors.length > sub.floorsCount && (
                          <div className="mt-1.5 text-[10px] font-bold text-amber-800">
                            سيتم حذف آخر {savedFloors.length - sub.floorsCount} دور زائد عند الضغط على «حفظ التعديلات».
                          </div>
                        )}

                        {isConfirmingDelete && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-white px-2.5 py-2">
                            <div className="flex items-start gap-1.5 text-[11px] font-bold text-rose-900">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                              <div>
                                <div>تأكيد حذف المبنى «{sub.name}» من الكيان؟</div>
                                {sub.id && savedFloors.length > 0 && (
                                  <div className="mt-0.5 text-[10px] font-medium text-rose-700">
                                    سيتم حذف {savedFloors.length} أدوار، {savedRoomsCount} غرفة، و{' '}
                                    {savedElementsCount} عنصر مع وصلاتها.
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubKey(null)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-slate-100 cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSubFacilityAt(idx)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Engineering Notes */}
            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <label className="flex items-center gap-1.5 text-xs font-bold text-black">
                <FileText className="h-4 w-4 text-sky-700" />
                <span>ملاحظات واشتراطات المنشأة الهندسية</span>
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أي اشتراطات خاصة بغرف السيرفرات، الربط بين المباني، أو تغطية Wi-Fi..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
              {!isOnboarding && (
                <button
                  type="button"
                  onClick={closeFacilityModal}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
              )}
              <button
                type="submit"
                className="flex items-center gap-2 rounded-xl bg-sky-700 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-sky-800 transition cursor-pointer"
              >
                <span>
                  {isEditMode
                    ? 'حفظ التعديلات على الكيان والمرافق'
                    : 'التالي: إدخال عدد المرافق التابعة للكيان'}
                </span>
                {!isEditMode && <ArrowLeft className="h-4 w-4" />}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Number of Affiliated Facilities + Floor Counts per Facility */}
        {step === 2 && !isEditMode && (
          <div className="max-h-[80vh] overflow-y-auto p-6 space-y-5">
            {/* Count Selector Hero */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-black">
                    <Building className="h-4 w-4 text-sky-700" />
                    <span>عدد المرافق التابعة للكيان ({organizationName || facilityName})</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-800">
                    أدخل عدد المباني أو المرافق التابعة لهذا الكيان؛ ولكل مرفق عدد أدواره المستقلة.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleFacilitiesCountChange(num)}
                      className={`h-9 w-10 rounded-lg border text-xs font-bold transition cursor-pointer ${
                        facilitiesCount === num
                          ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                          : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                  <input
                    aria-label="عدد المرافق التابعة للكيان"
                    type="number"
                    min={1}
                    max={25}
                    value={facilitiesCount}
                    onChange={(e) => handleFacilitiesCountChange(Number(e.target.value))}
                    className="font-mono-tech h-9 w-16 rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-bold text-black focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Affiliated Facilities List */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-black">
                  <Layers className="h-4 w-4 text-sky-700" />
                  <span>
                    تفاصيل المرافق ({facilitiesCount} مرافق • إجمالي {totalFloorsAll} أدوار)
                  </span>
                </div>

                {facilitiesCount > 1 && (
                  <button
                    type="button"
                    onClick={cloneFirstFacilitySpecsToAll}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-sky-700" />
                    <span>تطبيق مواصفات المرفق الأول على المرافق المتماثلة</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {subFacilities.map((sub, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                  >
                    <div className="flex min-w-[220px] flex-1 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-xs font-extrabold text-sky-800">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={sub.name}
                        onChange={(e) => updateSubFacilityField(idx, { name: e.target.value })}
                        placeholder={`المرفق ${idx + 1}`}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <label className="text-xs font-bold text-black">الرمز:</label>
                        <input
                          type="text"
                          maxLength={6}
                          value={sub.code}
                          title="تغيير رقم المبنى (مثل B1 أو B2) يغيّر ترتيبه التسلسلي تلقائياً"
                          onChange={(e) =>
                            updateSubFacilityField(idx, { code: e.target.value.toUpperCase() })
                          }
                          onBlur={(e) => handleCommitSubFacilityCode(idx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCommitSubFacilityCode(idx, e.currentTarget.value);
                            }
                          }}
                          className="font-mono-tech w-16 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-center text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-xs font-bold text-black">عدد الأدوار:</label>
                        <div className="flex items-center rounded-lg border border-slate-300 bg-slate-50">
                          <button
                            type="button"
                            onClick={() =>
                              updateSubFacilityFloorsCount(idx, sub.floorsCount - 1)
                            }
                            className="px-2.5 py-1 text-xs font-bold text-black hover:bg-slate-200 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={sub.floorsCount}
                            onChange={(e) =>
                              updateSubFacilityFloorsCount(idx, Number(e.target.value))
                            }
                            className="font-mono-tech w-11 bg-white py-1 text-center text-xs font-bold text-black focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSubFacilityFloorsCount(idx, sub.floorsCount + 1)
                            }
                            className="px-2.5 py-1 text-xs font-bold text-black hover:bg-slate-200 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {facilitiesCount > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSubFacilityAt(idx)}
                          title={`حذف ${sub.name}`}
                          aria-label={`حذف ${sub.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" />
                <span>السابق: بيانات الكيان والمنشأة</span>
              </button>

              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex items-center gap-2 rounded-xl bg-sky-700 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-sky-800 transition cursor-pointer"
              >
                <span>التالي: تحديد غرف المبنى الإداري وطريقة الرسم</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Building Rooms per Floor + Drawing Method Selection */}
        {step === 3 && !isEditMode && activeSub && (
          <div className="max-h-[80vh] overflow-y-auto p-6 space-y-5">
            {/* Rooms Per Facility Floor */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-black">
                    <DoorOpen className="h-4 w-4 text-sky-700" />
                    <span>المبنى الإداري / المرفق: على كم غرفة يحتوي كل دور؟</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-800">
                    الإجمالي عبر الكيان:{' '}
                    <span className="font-bold">{facilitiesCount} مرافق</span> •{' '}
                    <span className="font-bold">{totalRoomsAll} غرفة</span> في المبنى والأدوار.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeSub.floorPlans.length > 1 && (
                    <button
                      type="button"
                      onClick={() => applyFirstFloorToCurrentSub(selectedSubIdx)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-black hover:border-sky-600 hover:bg-sky-50 cursor-pointer"
                    >
                      تعميم على أدوار المرفق
                    </button>
                  )}
                  {facilitiesCount > 1 && (
                    <button
                      type="button"
                      onClick={cloneActiveSubDistributionToAll}
                      className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-sky-100 cursor-pointer"
                    >
                      تعميم على جميع المرافق المتماثلة
                    </button>
                  )}
                </div>
              </div>

              {/* Sub-Facility Tabs */}
              {facilitiesCount > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {subFacilities.map((sub, idx) => {
                    const isSelected = idx === selectedSubIdx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedSubIdx(idx)}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isSelected
                            ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                            : 'border-slate-300 bg-white text-black hover:border-sky-400'
                        }`}
                      >
                        <Building className="h-3.5 w-3.5" />
                        <span>{sub.name}</span>
                        <span
                          className={`font-mono-tech text-[10px] ${
                            isSelected ? 'text-sky-100' : 'text-neutral-700'
                          }`}
                        >
                          ({sub.floorsCount})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-3 space-y-2.5">
                {activeSub.floorPlans.map((fp) => (
                  <div
                    key={`${selectedSubIdx}-${fp.floorNumber}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-xs font-extrabold text-sky-800 border border-sky-200">
                        {fp.floorNumber}
                      </span>
                      <span className="text-xs font-bold text-black">
                        {activeSub.name} — {floorDisplayName(fp.floorNumber)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-bold text-black">
                          على كم غرفة يحتوي؟
                        </label>
                        <div className="flex items-center rounded-lg border border-slate-300 bg-slate-50">
                          <button
                            type="button"
                            onClick={() =>
                              updateFloorPlanCount(
                                selectedSubIdx,
                                fp.floorNumber,
                                'roomsCount',
                                fp.roomsCount - 1
                              )
                            }
                            className="px-2.5 py-1 text-xs font-bold text-black hover:bg-slate-200 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={fp.roomsCount}
                            onChange={(e) =>
                              updateFloorPlanCount(
                                selectedSubIdx,
                                fp.floorNumber,
                                'roomsCount',
                                Number(e.target.value)
                              )
                            }
                            className="font-mono-tech w-12 bg-white py-1 text-center text-xs font-bold text-black focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateFloorPlanCount(
                                selectedSubIdx,
                                fp.floorNumber,
                                'roomsCount',
                                fp.roomsCount + 1
                              )
                            }
                            className="px-2.5 py-1 text-xs font-bold text-black hover:bg-slate-200 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Method Selection: Auto Layout vs Blank Canvas */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-black">اختر طريقة رسم مخطط المنشأة:</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {/* Method 1: Auto Layout */}
                <button
                  type="button"
                  onClick={() => setCreationMethod('autoLayout')}
                  className={`flex flex-col items-start rounded-2xl border-2 p-4 text-right transition cursor-pointer ${
                    creationMethod === 'autoLayout'
                      ? 'border-sky-700 bg-sky-50/70 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                      <LayoutGrid className="h-5 w-5" />
                    </div>
                    {creationMethod === 'autoLayout' && (
                      <CheckCircle2 className="h-5 w-5 text-sky-700" />
                    )}
                  </div>
                  <div className="mt-3 text-sm font-extrabold text-black">
                    الطريقة الأولى: إنشاء الغرف تلقائياً داخل المبنى
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-800">
                    يقوم النظام ببناء الغرف المحددة وتوزيعها تلقائياً لكل مبنى ودور لتبدأ فوراً بتوصيل نقاط الشبكة والأجهزة والكابلات داخلها.
                  </p>
                </button>

                {/* Method 2: Blank Page to Draw Floor Plan & Build Rooms */}
                <button
                  type="button"
                  onClick={() => setCreationMethod('blank')}
                  className={`flex flex-col items-start rounded-2xl border-2 p-4 text-right transition cursor-pointer ${
                    creationMethod === 'blank'
                      ? 'border-sky-700 bg-sky-50/70 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                      <FilePlus2 className="h-5 w-5" />
                    </div>
                    {creationMethod === 'blank' && (
                      <CheckCircle2 className="h-5 w-5 text-sky-700" />
                    )}
                  </div>
                  <div className="mt-3 text-sm font-extrabold text-black">
                    الطريقة الثانية: صفحة فارغة لرسم المخطط وبناء الغرف
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-800">
                    تفتح صفحة هندسية بيضاء فارغة بالكامل مع تفعيل أداة «بناء غرفة» لتصمم الغرف وتوزع أجهزة الشبكة بداخلها.
                  </p>
                </button>
              </div>

              {creationMethod === 'autoLayout' && totalRoomsAll > 0 && (
                <label className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs font-bold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCorridorOnFloors}
                    onChange={(e) => setIncludeCorridorOnFloors(e.target.checked)}
                    className="accent-amber-700"
                  />
                  <span>إدراج ممر حركة وتوزيع رئيسي تلقائياً بين غرف المبنى في كل دور</span>
                </label>
              )}

              {creationMethod === 'autoLayout' && totalRoomsAll === 0 && (
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-black cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSampleFloorplan}
                    onChange={(e) => setIncludeSampleFloorplan(e.target.checked)}
                    className="accent-sky-700"
                  />
                  <span>إرفاق المخطط المعماري التوضيحي للدور الأرضي في المرفق الأول</span>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" />
                <span>السابق: المرافق التابعة ({facilitiesCount})</span>
              </button>

              <button
                type="button"
                onClick={handleFinalCreate}
                className="rounded-xl bg-emerald-700 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 transition cursor-pointer"
              >
                {creationMethod === 'blank'
                  ? 'فتح الصفحة الفارغة والبدء ببناء الغرف'
                  : 'إنشاء المخطط والبدء بالتصميم'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
