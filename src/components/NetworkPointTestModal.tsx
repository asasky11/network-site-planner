import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Hash,
  Layers,
  Lock,
  MapPin,
  Network,
  PlugZap,
  PlusCircle,
  Radar,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import { networkApi } from '../services/api';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  NetworkElement,
  NetworkPointCodeFormat,
  NetworkPointTestRecord,
  NetworkPointTestStatus,
  RemoteHostTestResult,
} from '../types/network';
import { sortFloorsArchitecturally } from '../utils/floorOrder';
import {
  buildNetworkPointCode,
  buildNetworkPointLabelCardText,
  findDuplicatePointCodes,
  getFloorCodeToken,
  NETWORK_POINT_CODE_FORMAT_LABELS,
  NETWORK_POINT_TEST_STATUS_LABELS,
  normalizePointNumber,
  parseNetworkPointNumberFromCode,
  POINT_LOCATION_QUICK_PRESETS,
  resolveNetworkPointLocationSummary,
  resolvePointRackCode,
  suggestNextPointNumber,
} from '../utils/networkPointIdentity';

export const NetworkPointTestModal: React.FC = () => {
  const target = usePlannerStore((s) => s.networkPointTestTarget);
  const setTarget = usePlannerStore((s) => s.setNetworkPointTestTarget);
  const saveNetworkPointDefinition = usePlannerStore((s) => s.saveNetworkPointDefinition);
  const switchSite = usePlannerStore((s) => s.switchSite);
  const setActivePage = usePlannerStore((s) => s.setActivePage);
  const setSelectedElement = usePlannerStore((s) => s.setSelectedElement);
  const currentUser = usePlannerStore((s) => s.currentUser);
  const subFacilities = usePlannerStore((s) => s.subFacilities);
  const sites = usePlannerStore((s) => s.sites);
  const activeSiteId = usePlannerStore((s) => s.activeSiteId);
  const lockedSiteIds = usePlannerStore((s) => s.lockedSiteIds);
  const latestNetworkScan = usePlannerStore((s) => s.latestNetworkScan);
  const networkMonitor = usePlannerStore((s) => s.networkMonitor);

  const canDesign = userHasPermission(currentUser, 'workspace:design');
  const canScan = userHasPermission(currentUser, 'network:scan');

  // Target mode: edit existing wallJack or create new wallJack
  const [pointMode, setPointMode] = useState<'existing' | 'new'>('new');
  const [selectedExistingJackId, setSelectedExistingJackId] = useState<string>('');
  const [sourceSiteId, setSourceSiteId] = useState<string>('');

  // Location fields
  const [buildingId, setBuildingId] = useState<string>('');
  const [floorId, setFloorId] = useState<string>('');
  const [roomId, setRoomId] = useState<string>('');
  const [deskId, setDeskId] = useState<string>('');
  const [pointLocation, setPointLocation] = useState<string>('');

  // Point identity & coding fields
  const [pointNumber, setPointNumber] = useState<string>('01');
  const [codeFormat, setCodeFormat] = useState<NetworkPointCodeFormat>('standard');
  const [customCode, setCustomCode] = useState<string>('');
  const [jackVariant, setJackVariant] = useState<'single' | 'dual'>('single');
  const [patchPanelPort, setPatchPanelPort] = useState<string>('');
  const [switchPort, setSwitchPort] = useState<string>('');
  const [vlanId, setVlanId] = useState<string>('');
  const [connectedSwitchId, setConnectedSwitchId] = useState<string>('');
  const [autoConnectCable, setAutoConnectCable] = useState<boolean>(true);
  const [ipAddress, setIpAddress] = useState<string>('');
  const [serialOrMac, setSerialOrMac] = useState<string>('');

  // Live test & status fields
  const [testHostInput, setTestHostInput] = useState<string>('');
  const [testPortInput, setTestPortInput] = useState<string>('');
  const [testLoading, setTestLoading] = useState<boolean>(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [liveTestResult, setLiveTestResult] = useState<RemoteHostTestResult | null>(null);
  const [testStatus, setTestStatus] = useState<NetworkPointTestStatus>('untested');
  const [linkSpeedMbps, setLinkSpeedMbps] = useState<string>('1000 Mbps (1G)');
  const [testNotes, setTestNotes] = useState<string>('');

  // UI feedback
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [copiedCard, setCopiedCard] = useState<boolean>(false);

  const discoveredDevice = useMemo(() => {
    if (!target?.discoveredDeviceId || !latestNetworkScan) return null;
    return latestNetworkScan.devices.find((d) => d.id === target.discoveredDeviceId) ?? null;
  }, [latestNetworkScan, target?.discoveredDeviceId]);

  const loadExistingJackIntoForm = (jack: NetworkElement, jackSiteId: string) => {
    const siteObj = sites.find((s) => s.id === jackSiteId);
    const resolvedBldId = siteObj?.subFacilityId ?? subFacilities[0]?.id ?? '';
    const existingCode = (jack.pointCode || jack.name || '').trim();
    const parsedNum =
      jack.pointNumber || parseNetworkPointNumberFromCode(existingCode) || '01';

    setPointMode('existing');
    setSelectedExistingJackId(jack.id);
    setSourceSiteId(jackSiteId);
    setBuildingId(resolvedBldId);
    setFloorId(jackSiteId);
    setRoomId(jack.roomId ?? '');
    setDeskId(jack.assignedDeskId ?? '');
    setPointLocation(jack.pointLocation ?? '');
    setPointNumber(parsedNum);
    setCodeFormat(jack.pointCodeFormat ?? 'custom');
    setCustomCode(existingCode);
    setJackVariant(jack.jackVariant ?? 'single');
    setPatchPanelPort(jack.patchPanelPort ?? '');
    setSwitchPort(jack.switchPort ?? '');
    setVlanId(jack.vlanId ?? '');
    setConnectedSwitchId(jack.connectedSwitchId ?? '');
    setIpAddress((prev) => jack.ipAddress || prev);
    setSerialOrMac((prev) => jack.serialOrMac || prev);
    if (jack.pointTest) {
      setTestStatus(jack.pointTest.status);
      if (jack.pointTest.linkSpeedMbps) setLinkSpeedMbps(jack.pointTest.linkSpeedMbps);
      if (jack.pointTest.notes) setTestNotes(jack.pointTest.notes);
    }
  };

  // Initialize modal state whenever a new target opens
  useEffect(() => {
    if (!target) return;
    setSaveError(null);
    setSavedFeedback(null);
    setTestError(null);
    setCopiedCard(false);

    // 1. Find explicitly targeted wallJack (or a wallJack linked to the discovered device / room)
    let matchedJack: NetworkElement | undefined;
    let matchedJackSiteId: string | undefined;

    if (target.elementId) {
      const preferredSite = target.siteId
        ? sites.find((s) => s.id === target.siteId)
        : sites.find((s) => s.id === activeSiteId);
      const inPreferred = preferredSite?.elements.find(
        (e) => e.id === target.elementId && e.type === 'wallJack'
      );
      if (preferredSite && inPreferred) {
        matchedJack = inPreferred;
        matchedJackSiteId = preferredSite.id;
      } else {
        for (const s of sites) {
          const found = s.elements.find(
            (e) => e.id === target.elementId && e.type === 'wallJack'
          );
          if (found) {
            matchedJack = found;
            matchedJackSiteId = s.id;
            break;
          }
        }
      }
    }

    // If opened from Network Testing for a discovered device, try finding an already-linked wallJack
    if (!matchedJack && discoveredDevice) {
      for (const s of sites) {
        const linked = s.elements.find(
          (e) =>
            e.type === 'wallJack' &&
            (e.linkedDiscoveredDeviceId === discoveredDevice.id ||
              e.id === discoveredDevice.matchedElementId ||
              (e.ipAddress && e.ipAddress === discoveredDevice.ipAddress))
        );
        if (linked) {
          matchedJack = linked;
          matchedJackSiteId = s.id;
          break;
        }
      }
    }

    // Determine initial floor & building
    const initialFloor =
      (matchedJackSiteId ? sites.find((s) => s.id === matchedJackSiteId) : undefined) ??
      (target.siteId ? sites.find((s) => s.id === target.siteId) : undefined) ??
      (discoveredDevice?.assignedFloorId
        ? sites.find((s) => s.id === discoveredDevice.assignedFloorId)
        : undefined) ??
      (target.buildingId
        ? sites.find((s) => s.subFacilityId === target.buildingId)
        : undefined) ??
      sites.find((s) => s.id === activeSiteId) ??
      sites[0];

    const initialBuildingId =
      target.buildingId ??
      discoveredDevice?.assignedBuildingId ??
      initialFloor?.subFacilityId ??
      subFacilities[0]?.id ??
      '';

    const initialRoomId =
      matchedJack?.roomId ?? target.roomId ?? discoveredDevice?.assignedRoomId ?? '';
    const initialDeskId =
      matchedJack?.assignedDeskId ?? discoveredDevice?.assignedDeskId ?? '';

    const initialIp =
      target.initialRemoteTest?.remoteAddress ||
      discoveredDevice?.ipAddress ||
      matchedJack?.ipAddress ||
      '';
    const initialMac = discoveredDevice?.macAddress || matchedJack?.serialOrMac || '';

    // Find a sensible default test host (device IP, patched endpoint IP, switch IP, or gateway)
    let defaultTestHost =
      target.initialTargetHost ||
      target.initialRemoteTest?.computerName ||
      discoveredDevice?.ipAddress ||
      matchedJack?.ipAddress ||
      '';
    if (!defaultTestHost && matchedJack && initialFloor) {
      const patched = initialFloor.elements.find(
        (e) => e.connectedSwitchId === matchedJack!.id && e.ipAddress
      );
      if (patched?.ipAddress) {
        defaultTestHost = patched.ipAddress;
      } else if (matchedJack.connectedSwitchId) {
        const sw = sites
          .flatMap((s) => s.elements)
          .find((e) => e.id === matchedJack!.connectedSwitchId);
        if (sw?.ipAddress) defaultTestHost = sw.ipAddress;
      }
    }
    if (!defaultTestHost && networkMonitor?.defaultGatewayIp) {
      defaultTestHost = networkMonitor.defaultGatewayIp;
    }

    setTestHostInput(defaultTestHost);
    setTestPortInput(
      target.initialRemoteTest?.remotePort ? String(target.initialRemoteTest.remotePort) : ''
    );
    setLiveTestResult(target.initialRemoteTest ?? null);
    setIpAddress(initialIp);
    setSerialOrMac(initialMac);

    if (matchedJack && matchedJackSiteId) {
      loadExistingJackIntoForm(matchedJack, matchedJackSiteId);
      // If a live test just completed, reflect its status immediately
      if (target.initialRemoteTest) {
        setTestStatus(target.initialRemoteTest.pingSucceeded ? 'passed' : 'failed');
      } else if (discoveredDevice && !matchedJack.pointTest) {
        setTestStatus(
          discoveredDevice.deviceStatus === 'offline_dormant'
            ? 'failed'
            : discoveredDevice.deviceStatus === 'silent_idle'
            ? 'warning'
            : 'passed'
        );
      }
      if (initialIp && !matchedJack.ipAddress) setIpAddress(initialIp);
      if (initialMac && !matchedJack.serialOrMac) setSerialOrMac(initialMac);
    } else {
      const nextNum = suggestNextPointNumber(initialFloor);
      setPointMode('new');
      setSelectedExistingJackId('');
      setSourceSiteId('');
      setBuildingId(initialBuildingId);
      setFloorId(initialFloor?.id ?? '');
      setRoomId(initialRoomId);
      setDeskId(initialDeskId);
      setPointLocation(discoveredDevice?.assignedLocation ?? '');
      setPointNumber(nextNum);
      setCodeFormat('standard');
      setCustomCode('');
      setJackVariant('single');
      setPatchPanelPort('');
      setSwitchPort('');
      setVlanId('');
      const floorSwitches = (initialFloor?.elements ?? []).filter((e) => e.type === 'switch');
      setConnectedSwitchId(floorSwitches[0]?.id ?? '');
      setAutoConnectCable(true);
      setLinkSpeedMbps('1000 Mbps (1G)');
      setTestNotes('');

      if (target.initialRemoteTest) {
        setTestStatus(target.initialRemoteTest.pingSucceeded ? 'passed' : 'failed');
      } else if (discoveredDevice) {
        setTestStatus(
          discoveredDevice.deviceStatus === 'offline_dormant'
            ? 'failed'
            : discoveredDevice.deviceStatus === 'silent_idle'
            ? 'warning'
            : 'passed'
        );
      } else {
        setTestStatus('untested');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const floorsForBuilding = useMemo(() => {
    const filtered = buildingId
      ? sites.filter((s) => s.subFacilityId === buildingId)
      : sites;
    return sortFloorsArchitecturally(filtered.length > 0 ? filtered : sites);
  }, [buildingId, sites]);

  const selectedFloor = useMemo(
    () => sites.find((s) => s.id === floorId) ?? floorsForBuilding[0] ?? sites[0],
    [floorId, floorsForBuilding, sites]
  );

  const selectedBuilding = useMemo(
    () =>
      subFacilities.find(
        (sf) => sf.id === (buildingId || selectedFloor?.subFacilityId)
      ) ?? null,
    [buildingId, selectedFloor?.subFacilityId, subFacilities]
  );

  const existingJacksOnFloor = useMemo(
    () => (selectedFloor?.elements ?? []).filter((e) => e.type === 'wallJack'),
    [selectedFloor]
  );

  const roomsOnFloor = useMemo(() => selectedFloor?.rooms ?? [], [selectedFloor]);

  const desksForRoom = useMemo(() => {
    const allDesks = selectedFloor?.desks ?? [];
    if (!roomId) return allDesks;
    return allDesks.filter((d) => d.roomId === roomId);
  }, [roomId, selectedFloor]);

  const switchesInBuilding = useMemo(() => {
    const bldId = selectedFloor?.subFacilityId;
    const siblingFloors = bldId
      ? sites.filter((s) => s.subFacilityId === bldId)
      : selectedFloor
      ? [selectedFloor]
      : [];
    const list: Array<{ element: NetworkElement; floorName: string; rackCode: string }> = [];
    for (const fl of sortFloorsArchitecturally(siblingFloors)) {
      for (const el of fl.elements) {
        if (el.type === 'switch') {
          const rack = fl.elements.find((r) => r.type === 'rack' && r.id === el.rackId);
          list.push({
            element: el,
            floorName: fl.name,
            rackCode: rack?.rackCode || 'R1',
          });
        }
      }
    }
    return list;
  }, [selectedFloor, sites]);

  const switchesInOtherBuildings = useMemo(() => {
    const bldId = selectedFloor?.subFacilityId;
    const otherFloors = selectedFloor
      ? sites.filter((s) =>
          bldId ? s.subFacilityId !== bldId : s.id !== selectedFloor.id
        )
      : [];
    const subById = new Map(subFacilities.map((sf) => [sf.id, sf]));
    const list: Array<{
      element: NetworkElement;
      floorName: string;
      buildingName: string;
      rackCode: string;
    }> = [];
    for (const fl of sortFloorsArchitecturally(otherFloors)) {
      const bldName =
        (fl.subFacilityId ? subById.get(fl.subFacilityId)?.name : undefined) ?? fl.name;
      for (const el of fl.elements) {
        if (el.type === 'switch') {
          const rack = fl.elements.find((r) => r.type === 'rack' && r.id === el.rackId);
          list.push({
            element: el,
            floorName: fl.name,
            buildingName: bldName,
            rackCode: rack?.rackCode || 'R1',
          });
        }
      }
    }
    return list;
  }, [selectedFloor, sites, subFacilities]);

  const resolvedRackCode = useMemo(
    () => resolvePointRackCode(selectedFloor, sites, connectedSwitchId || null),
    [connectedSwitchId, selectedFloor, sites]
  );

  const computedPointCode = useMemo(
    () =>
      buildNetworkPointCode({
        format: codeFormat,
        siteCode: selectedFloor?.siteCode,
        buildingCode: selectedBuilding?.code,
        floorBadge: getFloorCodeToken(selectedFloor),
        rackCode: resolvedRackCode,
        patchPanelCode: patchPanelPort,
        pointNumber,
        customCode,
      }),
    [
      codeFormat,
      customCode,
      patchPanelPort,
      pointNumber,
      resolvedRackCode,
      selectedBuilding?.code,
      selectedFloor,
    ]
  );

  const duplicateMatches = useMemo(
    () =>
      findDuplicatePointCodes(
        sites,
        subFacilities,
        computedPointCode,
        pointMode === 'existing' ? selectedExistingJackId : null
      ),
    [computedPointCode, pointMode, selectedExistingJackId, sites, subFacilities]
  );

  const selectedRoomObj = useMemo(
    () => roomsOnFloor.find((r) => r.id === roomId) ?? null,
    [roomId, roomsOnFloor]
  );

  const selectedDeskObj = useMemo(
    () => (selectedFloor?.desks ?? []).find((d) => d.id === deskId) ?? null,
    [deskId, selectedFloor]
  );

  const selectedSwitchObj = useMemo(
    () =>
      switchesInBuilding.find((sw) => sw.element.id === connectedSwitchId) ??
      switchesInOtherBuildings.find((sw) => sw.element.id === connectedSwitchId) ??
      null,
    [connectedSwitchId, switchesInBuilding, switchesInOtherBuildings]
  );

  const locationSummary = useMemo(
    () =>
      resolveNetworkPointLocationSummary({
        subFacility: selectedBuilding,
        floor: selectedFloor,
        room: selectedRoomObj,
        desk: selectedDeskObj,
        pointLocation,
      }),
    [pointLocation, selectedBuilding, selectedDeskObj, selectedFloor, selectedRoomObj]
  );

  const isTargetFloorLocked = Boolean(
    selectedFloor && lockedSiteIds.includes(selectedFloor.id)
  );

  if (!target) return null;

  const handleBuildingChange = (nextBldId: string) => {
    setBuildingId(nextBldId);
    const nextFloors = sortFloorsArchitecturally(
      sites.filter((s) => s.subFacilityId === nextBldId)
    );
    const nextFl = nextFloors[0] ?? sites[0];
    if (nextFl) {
      setFloorId(nextFl.id);
      setRoomId('');
      setDeskId('');
      if (pointMode === 'new') {
        setPointNumber(suggestNextPointNumber(nextFl));
      }
    }
  };

  const handleFloorChange = (nextFloorId: string) => {
    setFloorId(nextFloorId);
    setRoomId('');
    setDeskId('');
    const nextFl = sites.find((s) => s.id === nextFloorId);
    if (nextFl && pointMode === 'new') {
      setPointNumber(suggestNextPointNumber(nextFl));
    }
  };

  const handleRunLivePointTest = async () => {
    const cleanHost = testHostInput.trim();
    if (!cleanHost) {
      setTestError('أدخل عنوان IP أو اسم المضيف المراد اختباره عبر النقطة الشبكية.');
      return;
    }
    const portNum = testPortInput.trim() ? Number(testPortInput.trim()) : null;
    if (portNum !== null && (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535)) {
      setTestError('منفذ TCP يجب أن يكون بين 1 و 65535.');
      return;
    }
    setTestLoading(true);
    setTestError(null);
    try {
      const { result } = await networkApi.testRemoteConnection({
        computerName: cleanHost,
        port: portNum,
        traceRoute: false,
      });
      setLiveTestResult(result);
      if (result.remoteAddress && !ipAddress.trim()) {
        setIpAddress(result.remoteAddress);
      }
      if (result.pingSucceeded) {
        if (result.remotePort != null && result.tcpTestSucceeded === false) {
          setTestStatus('warning');
        } else {
          setTestStatus('passed');
        }
      } else {
        setTestStatus('failed');
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'تعذر إجراء اختبار الاتصال للنقطة');
    } finally {
      setTestLoading(false);
    }
  };

  const handleCopyLabelCard = async () => {
    const text = buildNetworkPointLabelCardText({
      pointNumber,
      pointCode: computedPointCode,
      locationSummary,
      patchPanelPort: patchPanelPort.trim() || undefined,
      switchName: selectedSwitchObj?.element.name,
      switchPort: switchPort.trim() || undefined,
      vlanId: vlanId.trim() || undefined,
      ipAddress: ipAddress.trim() || undefined,
      testStatus,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCard(true);
      setTimeout(() => setCopiedCard(false), 1800);
    } catch {
      // Ignore clipboard error in restricted environments
    }
  };

  const handleSave = async (navigateToFloorplan: boolean) => {
    setSaveError(null);
    setSavedFeedback(null);
    if (!canDesign) {
      setSaveError('ليس لديك صلاحية تعديل المخططات الهندسية لحفظ تعريف النقطة.');
      return;
    }
    if (!selectedFloor) {
      setSaveError('يرجى اختيار الدور الهدف لتعريف النقطة الشبكية.');
      return;
    }
    if (isTargetFloorLocked) {
      setSaveError(
        `الدور «${selectedFloor.name}» مقفول حالياً ضد التعديل. افتح القفل من المخطط أولاً أو اختر دوراً آخر.`
      );
      return;
    }
    const cleanCode = computedPointCode.trim();
    if (!cleanCode) {
      setSaveError('يرجى إدخال رقم النقطة والترميز الخاص بها قبل الحفظ.');
      return;
    }

    const testRecord: NetworkPointTestRecord | null =
      testStatus !== 'untested' || liveTestResult || testNotes.trim()
        ? {
            status: testStatus,
            testedAt: liveTestResult?.testedAt ?? new Date().toISOString(),
            testedFrom: target.source,
            targetHost: liveTestResult?.computerName || testHostInput.trim() || undefined,
            remoteAddress: liveTestResult?.remoteAddress || ipAddress.trim() || undefined,
            pingSucceeded: liveTestResult?.pingSucceeded ?? null,
            rttMs: liveTestResult?.rttMs ?? discoveredDevice?.rttMs ?? null,
            ttl: liveTestResult?.ttl ?? discoveredDevice?.ttl ?? null,
            tcpPort: liveTestResult?.remotePort ?? null,
            tcpTestSucceeded: liveTestResult?.tcpTestSucceeded ?? null,
            interfaceAlias: liveTestResult?.interfaceAlias || discoveredDevice?.interfaceName || undefined,
            sourceAddress: liveTestResult?.sourceAddress || undefined,
            nextHop: liveTestResult?.nextHop || undefined,
            linkSpeedMbps: linkSpeedMbps.trim() || undefined,
            testedBy: currentUser?.fullName || currentUser?.username || undefined,
            notes: testNotes.trim() || undefined,
          }
        : null;

    setSaving(true);
    try {
      const saved = await saveNetworkPointDefinition({
        elementId: pointMode === 'existing' ? selectedExistingJackId || null : null,
        sourceSiteId: pointMode === 'existing' ? sourceSiteId || selectedFloor.id : null,
        targetSiteId: selectedFloor.id,
        buildingId: selectedBuilding?.id ?? selectedFloor.subFacilityId ?? null,
        roomId: roomId || null,
        deskId: deskId || null,
        pointNumber: normalizePointNumber(pointNumber),
        pointCode: cleanCode,
        pointCodeFormat: codeFormat,
        pointLocation: pointLocation.trim() || undefined,
        jackVariant,
        patchPanelPort: patchPanelPort.trim() || undefined,
        switchPort: switchPort.trim() || undefined,
        vlanId: vlanId.trim() || undefined,
        connectedSwitchId: connectedSwitchId || null,
        autoConnectCable,
        ipAddress: ipAddress.trim() || undefined,
        serialOrMac: serialOrMac.trim() || undefined,
        linkedDiscoveredDeviceId: target.discoveredDeviceId ?? null,
        pointTest: testRecord,
      });

      if (!saved) {
        setSaveError('تعذر حفظ تعريف النقطة الشبكية (تأكد من أن الدور غير مقفول).');
        return;
      }

      if (navigateToFloorplan) {
        switchSite(saved.siteId);
        setSelectedElement(saved.elementId);
        setActivePage('canvas');
        setTarget(null);
      } else {
        setPointMode('existing');
        setSelectedExistingJackId(saved.elementId);
        setSourceSiteId(saved.siteId);
        setSavedFeedback(
          saved.created
            ? `تم إنشاء وتعريف النقطة الشبكية «${saved.pointCode}» (#${saved.pointNumber}) على الدور «${selectedFloor.name}» بنجاح.`
            : `تم تحديث تعريف ونتيجة اختبار النقطة الشبكية «${saved.pointCode}» (#${saved.pointNumber}) بنجاح.`
        );
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ تعريف النقطة الشبكية.');
    } finally {
      setSaving(false);
    }
  };

  const statusBadgeClass = (status: NetworkPointTestStatus) => {
    switch (status) {
      case 'passed':
        return 'border-emerald-400 bg-emerald-50 text-emerald-950';
      case 'warning':
        return 'border-amber-400 bg-amber-50 text-amber-950';
      case 'failed':
        return 'border-rose-400 bg-rose-50 text-rose-950';
      default:
        return 'border-slate-300 bg-slate-50 text-slate-800';
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) setTarget(null);
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white text-black shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <PlugZap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold">
                  اختبار وتعريف النقطة الشبكية (الرقم • الترميز • الموقع)
                </h2>
                <span className="rounded-md border border-sky-400/40 bg-sky-500/20 px-2 py-0.5 text-[10.5px] font-bold text-sky-100">
                  {target.source === 'floorplan'
                    ? 'من المخطط الهندسي'
                    : 'من اختبار الشبكات'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-300">
                اختبر اتصال النقطة الشبكية وحدد رقمها والترميز الهندسي وموقعها الدقيق ليتم توثيقها وربطها مباشرة على المخطط الهندسي وسجل فحص الشبكة.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTarget(null)}
            aria-label="إغلاق نافذة تعريف النقطة"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
          {/* Discovered Device Context Banner (if opened from Network Testing) */}
          {discoveredDevice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-sky-700 shrink-0" />
                <div>
                  <span className="font-extrabold text-sky-950">الجهاز المرتبط من فحص الشبكة: </span>
                  <span className="font-mono-tech font-extrabold text-black">
                    {discoveredDevice.hostname || discoveredDevice.ipAddress}
                  </span>
                  <span className="mx-1.5 text-slate-400">•</span>
                  <span className="font-mono-tech font-bold text-sky-900">
                    IP: {discoveredDevice.ipAddress}
                  </span>
                  {discoveredDevice.macAddress && (
                    <>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="font-mono-tech text-[11px] font-semibold text-neutral-700">
                        MAC: {discoveredDevice.macAddress}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <span className="text-[10.5px] font-bold text-sky-900">
                سيتم مزامنة الترميز والموقع مع سجل الجهاز تلقائياً
              </span>
            </div>
          )}

          {/* Mode Selector: Edit Existing Point vs Create New Point */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-black">
                اختر النقطة الشبكية المستهدفة للتعريف
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPointMode('existing');
                    if (!selectedExistingJackId && existingJacksOnFloor[0] && selectedFloor) {
                      loadExistingJackIntoForm(existingJacksOnFloor[0], selectedFloor.id);
                    }
                  }}
                  disabled={existingJacksOnFloor.length === 0}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-45 ${
                    pointMode === 'existing'
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                  }`}
                >
                  <PlugZap className="h-3.5 w-3.5" />
                  <span>نقطة موجودة على الدور ({existingJacksOnFloor.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPointMode('new');
                    setSelectedExistingJackId('');
                    setSourceSiteId('');
                    setCodeFormat('standard');
                    setPointNumber(suggestNextPointNumber(selectedFloor));
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                    pointMode === 'new'
                      ? 'border-sky-700 bg-sky-700 text-white'
                      : 'border-slate-300 bg-white text-black hover:bg-slate-100'
                  }`}
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>تعريف نقطة شبكية جديدة على المخطط</span>
                </button>
              </div>
            </div>

            {pointMode === 'existing' && existingJacksOnFloor.length > 0 && (
              <div>
                <select
                  aria-label="اختيار نقطة شبكية موجودة على الدور"
                  value={selectedExistingJackId}
                  onChange={(e) => {
                    const jack = existingJacksOnFloor.find((j) => j.id === e.target.value);
                    if (jack && selectedFloor) {
                      loadExistingJackIntoForm(jack, selectedFloor.id);
                    }
                  }}
                  className="font-mono-tech w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none"
                >
                  {existingJacksOnFloor.map((j) => {
                    const rm = roomsOnFloor.find((r) => r.id === j.roomId);
                    const stIcon =
                      j.pointTest?.status === 'passed'
                        ? '✓'
                        : j.pointTest?.status === 'warning'
                        ? '⚠'
                        : j.pointTest?.status === 'failed'
                        ? '✗'
                        : '○';
                    return (
                      <option key={j.id} value={j.id}>
                        {stIcon} {j.pointCode || j.name}
                        {j.pointNumber ? ` (#${j.pointNumber})` : ''}
                        {rm ? ` — ${rm.name}` : ''}
                        {j.pointLocation ? ` • ${j.pointLocation}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* Section 1: Live Network Point Connectivity Test & Status */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                <Terminal className="h-4 w-4 text-indigo-700" />
                <span>1) اختبار النقطة الشبكية والتحقق من الاتصال</span>
              </h3>
              <span
                className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold ${statusBadgeClass(
                  testStatus
                )}`}
              >
                الحالة: {NETWORK_POINT_TEST_STATUS_LABELS[testStatus]}
              </span>
            </div>

            {/* Inline Live Test Bar */}
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-[11px] font-bold text-black">
                  عنوان IP أو المضيف لاختبار النقطة (Ping / TCP)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={testHostInput}
                  onChange={(e) => setTestHostInput(e.target.value)}
                  placeholder="192.168.10.25 أو بوابة الشبكة..."
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div className="w-28">
                <label className="mb-1 block text-[11px] font-bold text-black">
                  منفذ TCP
                </label>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  value={testPortInput}
                  onChange={(e) =>
                    setTestPortInput(e.target.value.replace(/[^\d]/g, '').slice(0, 5))
                  }
                  placeholder="443 / 80"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!canScan || testLoading}
                onClick={() => void handleRunLivePointTest()}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-800 disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${testLoading ? 'animate-spin' : ''}`} />
                <span>{testLoading ? 'جارٍ الاختبار...' : 'اختبار النقطة الآن'}</span>
              </button>
            </div>

            {testError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                <span>{testError}</span>
              </div>
            )}

            {liveTestResult && (
              <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] sm:grid-cols-4">
                <div>
                  <span className="block text-[10px] font-bold text-neutral-600">
                    نتيجة Ping
                  </span>
                  <span
                    className={`font-mono-tech font-extrabold ${
                      liveTestResult.pingSucceeded ? 'text-emerald-800' : 'text-rose-800'
                    }`}
                  >
                    {liveTestResult.pingSucceeded ? 'True (متصل)' : 'False (لا استجابة)'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-neutral-600">
                    زمن الاستجابة (RTT)
                  </span>
                  <span className="font-mono-tech font-extrabold text-black">
                    {liveTestResult.rttMs != null
                      ? `${Math.round(liveTestResult.rttMs)} ms`
                      : '—'}
                    {liveTestResult.ttl != null ? ` • TTL=${liveTestResult.ttl}` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-neutral-600">
                    العنوان البعيد / البوابة
                  </span>
                  <span className="font-mono-tech font-bold text-sky-900">
                    {liveTestResult.remoteAddress || '—'}
                    {liveTestResult.nextHop ? ` → ${liveTestResult.nextHop}` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-neutral-600">
                    واجهة المصدر
                  </span>
                  <span className="font-mono-tech font-bold text-black">
                    {liveTestResult.interfaceAlias || '—'}
                    {liveTestResult.sourceAddress ? ` (${liveTestResult.sourceAddress})` : ''}
                  </span>
                </div>
              </div>
            )}

            {/* Verification Result Buttons + Link Speed + Notes */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  تقييم حالة اختبار النقطة (فعلي / ميداني)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'passed', label: 'ناجحة ✓', icon: CheckCircle2 },
                      { id: 'warning', label: 'تعمل بملاحظة ⚠', icon: AlertTriangle },
                      { id: 'failed', label: 'عطل / غير فعالة ✗', icon: XCircle },
                      { id: 'untested', label: 'لم تُختبر', icon: PlugZap },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = testStatus === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTestStatus(opt.id)}
                        className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                          active
                            ? statusBadgeClass(opt.id) + ' ring-2 ring-offset-1 ring-slate-400'
                            : 'border-slate-200 bg-white text-neutral-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    سرعة الربط المختبرة (Link Speed)
                  </label>
                  <select
                    value={linkSpeedMbps}
                    onChange={(e) => setLinkSpeedMbps(e.target.value)}
                    className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-indigo-600 focus:outline-none"
                  >
                    <option value="1000 Mbps (1G)">1000 Mbps (1 Gbps Gigabit)</option>
                    <option value="1000 Mbps + PoE+">1000 Mbps + PoE+ (طاقة وبيانات)</option>
                    <option value="100 Mbps">100 Mbps (Fast Ethernet)</option>
                    <option value="2.5 Gbps">2.5 Gbps (Multi-Gig)</option>
                    <option value="10 Gbps">10 Gbps (10GBASE-T)</option>
                    <option value="غير محدد">غير محدد</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    ملاحظات الفحص (اختياري)
                  </label>
                  <input
                    type="text"
                    value={testNotes}
                    onChange={(e) => setTestNotes(e.target.value)}
                    placeholder="مثال: تم الفحص بجهاز Fluke • الكيبل مطابق للمواصفة..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-black focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Point Number, Coding & Faceplate Label Preview */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                <Tag className="h-4 w-4 text-emerald-700" />
                <span>2) رقم النقطة الشبكية والترميز الخاص بها</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  const nextNum = suggestNextPointNumber(
                    selectedFloor,
                    pointMode === 'existing' ? selectedExistingJackId : null
                  );
                  setPointNumber(nextNum);
                  if (codeFormat === 'custom') setCodeFormat('standard');
                }}
                className="flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                <span>اقتراح الرقم التالي تلقائياً</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {/* Point Number */}
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-black">
                  <Hash className="h-3.5 w-3.5 text-emerald-700" />
                  <span>رقم النقطة (Point No.) *</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  aria-label="رقم النقطة الشبكية"
                  value={pointNumber}
                  onChange={(e) => setPointNumber(e.target.value)}
                  onBlur={() => setPointNumber(normalizePointNumber(pointNumber))}
                  placeholder="01"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {/* Coding Format */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  نمط الترميز الهندسي
                </label>
                <select
                  aria-label="نمط الترميز الهندسي"
                  value={codeFormat}
                  onChange={(e) => {
                    const fmt = e.target.value as NetworkPointCodeFormat;
                    if (fmt === 'custom' && !customCode.trim()) {
                      setCustomCode(computedPointCode);
                    }
                    setCodeFormat(fmt);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none"
                >
                  {(Object.keys(NETWORK_POINT_CODE_FORMAT_LABELS) as NetworkPointCodeFormat[]).map(
                    (fmt) => (
                      <option key={fmt} value={fmt}>
                        {NETWORK_POINT_CODE_FORMAT_LABELS[fmt].title}
                      </option>
                    )
                  )}
                </select>
              </div>

              {/* Point Code */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  الترميز الخاص بالنقطة (Point Code) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  aria-label="الترميز الخاص بالنقطة"
                  value={codeFormat === 'custom' ? customCode : computedPointCode}
                  onChange={(e) => {
                    setCodeFormat('custom');
                    setCustomCode(e.target.value);
                  }}
                  placeholder="ADM-GF-R1-P01"
                  className="font-mono-tech w-full rounded-xl border border-emerald-400 bg-white px-3 py-2 text-sm font-extrabold text-emerald-950 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Duplicate Code Warning */}
            {duplicateMatches.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  تنبيه: الترميز{' '}
                  <span className="font-mono-tech font-extrabold">{computedPointCode}</span> مستخدم
                  بالفعل في:{' '}
                  {duplicateMatches
                    .map((m) => `${m.buildingName} — ${m.siteName}`)
                    .join(' ، ')}
                  . يُفضل اختيار رقم نقطة فريد لتجنب التكرار.
                </div>
              </div>
            )}

            {/* Additional Cabling & Outlet Technical Details */}
            <div className="grid gap-2.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  نوع المخرج (RJ45)
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setJackVariant('single')}
                    className={`rounded-lg border py-1.5 text-[11px] font-extrabold cursor-pointer ${
                      jackVariant === 'single'
                        ? 'border-emerald-700 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-black'
                    }`}
                  >
                    مفرد 1×
                  </button>
                  <button
                    type="button"
                    onClick={() => setJackVariant('dual')}
                    className={`rounded-lg border py-1.5 text-[11px] font-extrabold cursor-pointer ${
                      jackVariant === 'dual'
                        ? 'border-emerald-700 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-black'
                    }`}
                  >
                    مزدوج 2×
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  لوحة التوصيل (Patch Panel)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={patchPanelPort}
                  onChange={(e) => setPatchPanelPort(e.target.value)}
                  placeholder="PP1-04"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  منفذ السويتش (Switch Port)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={switchPort}
                  onChange={(e) => setSwitchPort(e.target.value)}
                  placeholder="Gi1/0/12"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  VLAN / الشبكة الافتراضية
                </label>
                <input
                  type="text"
                  value={vlanId}
                  onChange={(e) => setVlanId(e.target.value)}
                  placeholder="VLAN 10"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-black focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Live Faceplate & Cable Sticker Preview */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-emerald-400 bg-white px-4 py-2.5">
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold text-emerald-800">
                  معاينة بطاقة وملصق النقطة الشبكية (Faceplate / Cable Label)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tech rounded-lg bg-slate-900 px-3 py-1 text-sm font-extrabold tracking-wider text-white">
                    {computedPointCode}
                  </span>
                  <span className="font-mono-tech rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-extrabold text-emerald-950">
                    نقطة #{normalizePointNumber(pointNumber)}
                  </span>
                  <span className="text-xs font-bold text-neutral-800">{locationSummary}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyLabelCard()}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-black hover:border-emerald-600 hover:bg-emerald-50 cursor-pointer"
              >
                {copiedCard ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    <span className="text-emerald-800">تم نسخ الملصق</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-700" />
                    <span>نسخ بطاقة الترميز</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Section 3: Architectural & Physical Location + Switch Wiring */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-black">
              <MapPin className="h-4 w-4 text-sky-700" />
              <span>3) موقع النقطة الشبكية والربط بالمخطط الهندسي</span>
            </h3>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-black">
                  <Building2 className="h-3.5 w-3.5 text-sky-700" />
                  <span>المبنى</span>
                </label>
                <select
                  aria-label="اختيار المبنى للنقطة الشبكية"
                  value={buildingId}
                  onChange={(e) => handleBuildingChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                >
                  {subFacilities.map((sf) => (
                    <option key={sf.id} value={sf.id}>
                      {sf.name} ({sf.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-black">
                  <Layers className="h-3.5 w-3.5 text-sky-700" />
                  <span>الدور</span>
                </label>
                <select
                  aria-label="اختيار الدور للنقطة الشبكية"
                  value={selectedFloor?.id ?? ''}
                  onChange={(e) => handleFloorChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                >
                  {floorsForBuilding.map((fl) => (
                    <option key={fl.id} value={fl.id}>
                      {fl.name} ({fl.siteCode})
                      {lockedSiteIds.includes(fl.id) ? ' 🔒 مقفول' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  الغرفة / الممر
                </label>
                <select
                  aria-label="اختيار الغرفة للنقطة الشبكية"
                  value={roomId}
                  onChange={(e) => {
                    setRoomId(e.target.value);
                    setDeskId('');
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                >
                  <option value="">— بدون تحديد غرفة —</option>
                  {roomsOnFloor.map((rm) => (
                    <option key={rm.id} value={rm.id}>
                      {rm.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  المكتب (اختياري)
                </label>
                <select
                  aria-label="اختيار المكتب للنقطة الشبكية"
                  value={deskId}
                  onChange={(e) => setDeskId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                >
                  <option value="">— بدون مكتب —</option>
                  {desksForRoom.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isTargetFloorLocked && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  الدور «{selectedFloor?.name}» مقفول حالياً ضد التعديل؛ افتح قفل المخطط لحفظ
                  التغييرات على هذا الدور.
                </span>
              </div>
            )}

            {/* Physical Location Description + Quick Presets */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-black">
                وصف الموقع التفصيلي للنقطة (الجدار / الارتفاع / العلامة المميزة)
              </label>
              <input
                type="text"
                aria-label="وصف الموقع التفصيلي للنقطة"
                value={pointLocation}
                onChange={(e) => setPointLocation(e.target.value)}
                placeholder="مثال: الجدار الشمالي — خلف مكتب الاستقبال — ارتفاع 45 سم..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-bold text-neutral-600">مواقع سريعة:</span>
                {POINT_LOCATION_QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setPointLocation((prev) =>
                        prev.trim()
                          ? prev.includes(preset)
                            ? prev
                            : `${prev.trim()} — ${preset}`
                          : preset
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold text-neutral-800 hover:border-sky-500 hover:bg-sky-50 hover:text-sky-950 cursor-pointer"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Connected Switch + IP/MAC */}
            <div className="grid gap-2.5 sm:grid-cols-3 pt-1 border-t border-slate-100">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-black">
                  <Network className="h-3.5 w-3.5 text-sky-700" />
                  <span>السويتش المغذي (الكابينة: {resolvedRackCode})</span>
                </label>
                <select
                  value={connectedSwitchId}
                  onChange={(e) => setConnectedSwitchId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                >
                  <option value="">— غير محدد —</option>
                  {switchesInBuilding.length > 0 && (
                    <optgroup label="سويتشات نفس المبنى">
                      {switchesInBuilding.map((sw) => (
                        <option key={sw.element.id} value={sw.element.id}>
                          {sw.element.name} ({sw.floorName} • {sw.rackCode})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {switchesInOtherBuildings.length > 0 && (
                    <optgroup label="🏢 سويتشات مباني أخرى (ربط بين المباني)">
                      {switchesInOtherBuildings.map((sw) => (
                        <option key={sw.element.id} value={sw.element.id}>
                          {sw.buildingName} ({sw.floorName}) — {sw.element.name} ({sw.rackCode})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {connectedSwitchId && (
                  <label className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-bold text-neutral-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoConnectCable}
                      onChange={(e) => setAutoConnectCable(e.target.checked)}
                      className="h-3.5 w-3.5 accent-emerald-700"
                    />
                    <span>رسم وربط كيبل تلقائياً بين السويتش والنقطة</span>
                  </label>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  عنوان IP الملاحظ على النقطة (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={ipAddress}
                  onChange={(e) => setIpAddress(e.target.value)}
                  placeholder="192.168.10.25"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  عنوان MAC للجهاز المتصل (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={serialOrMac}
                  onChange={(e) => setSerialOrMac(e.target.value)}
                  placeholder="AA:BB:CC:DD:EE:FF"
                  className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-black focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {saveError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <span>{saveError}</span>
            </div>
          )}

          {savedFeedback && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-extrabold text-emerald-950">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{savedFeedback}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => setTarget(null)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
          >
            إغلاق
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canDesign || saving || isTargetFloorLocked}
              onClick={() => void handleSave(false)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50 transition cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'جارٍ الحفظ...' : 'حفظ تعريف النقطة'}</span>
            </button>

            <button
              type="button"
              disabled={!canDesign || saving || isTargetFloorLocked}
              onClick={() => void handleSave(true)}
              className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-sky-800 disabled:opacity-50 transition cursor-pointer"
            >
              <MapPin className="h-4 w-4" />
              <span>حفظ وعرض النقطة على المخطط الهندسي</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
