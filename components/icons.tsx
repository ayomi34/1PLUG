// Lucide icon set (lucide-react) wrapped behind the app's icon names so
// components keep a stable API: <IconWallet size={20} />.
import {
  Smartphone, Wifi, Zap, Tv, GraduationCap, Wallet, List, LayoutGrid,
  Home, User, Copy, CircleCheck, ArrowLeft, ChevronRight, Send, CirclePlus,
  Search, Eye, EyeOff, ArrowRight, Bell, Headset, ScanQrCode, ShieldCheck, Lock, KeyRound, Landmark, MessageCircle, CircleHelp, FileText, Code, LogOut, RefreshCw, Check, ReceiptText, CreditCard, Database, Link2, Gift, ChevronLeft, ChevronDown, ContactRound, X, ListFilter, Fingerprint, EllipsisVertical,
  type LucideIcon,
} from "lucide-react";

interface P { size?: number; strokeWidth?: number }

const wrap =
  (Icon: LucideIcon) =>
  ({ size = 24, strokeWidth = 2 }: P) => (
    <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />
  );

export const IconSmartphone = wrap(Smartphone);
export const IconSignal = wrap(Wifi);
export const IconBolt = wrap(Zap);
export const IconTv = wrap(Tv);
export const IconCap = wrap(GraduationCap);
export const IconWallet = wrap(Wallet);
export const IconList = wrap(List);
export const IconGrid = wrap(LayoutGrid);
export const IconHome = wrap(Home);
export const IconUser = wrap(User);
export const IconCopy = wrap(Copy);
export const IconCheckCircle = wrap(CircleCheck);
export const IconArrowLeft = wrap(ArrowLeft);
export const IconChevronRight = wrap(ChevronRight);
export const IconSend = wrap(Send);
export const IconPlusCircle = wrap(CirclePlus);
export const IconSearch = wrap(Search);
export const IconEye = wrap(Eye);
export const IconLogout = wrap(LogOut);
export const IconRefresh = wrap(RefreshCw);
export const IconReceipt = wrap(ReceiptText);
export const IconCard = wrap(CreditCard);
export const IconDatabase = wrap(Database);
export const IconLink = wrap(Link2);
export const IconGift = wrap(Gift);
export const IconFingerprint = wrap(Fingerprint);
export const IconCheck = wrap(Check);
export const IconMoreVertical = wrap(EllipsisVertical);
export const IconChevronLeft = wrap(ChevronLeft);
export const IconChevronDown = wrap(ChevronDown);
export const IconContact = wrap(ContactRound);
export const IconEyeOff = wrap(EyeOff);
export const IconArrowRight = wrap(ArrowRight);
export const IconBell = wrap(Bell);
export const IconHeadset = wrap(Headset);
export const IconScanQr = wrap(ScanQrCode);
export const IconShield = wrap(ShieldCheck);
export const IconLock = wrap(Lock);
export const IconKey = wrap(KeyRound);
export const IconBank = wrap(Landmark);
export const IconChat = wrap(MessageCircle);
export const IconHelp = wrap(CircleHelp);
export const IconFileText = wrap(FileText);
export const IconCode = wrap(Code);
export const IconX = wrap(X);
export const IconFilter = wrap(ListFilter);
