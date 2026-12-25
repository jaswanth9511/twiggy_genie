import { useState } from 'react';
import { Briefcase, Home, Loader2, MapPin } from 'lucide-react';
import { CITIES } from '../types';

const LABEL_PRESETS = [
  { id: 'Home', icon: Home },
  { id: 'Work', icon: Briefcase },
  { id: 'Other', icon: MapPin },
] as const;

export interface AddressFormValues {
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  landmark?: string | null;
  city: string;
  pincode?: string | null;
  is_default: boolean;
}

interface Props {
  defaultName?: string;
  defaultPhone?: string;
  defaultCity?: string;
  saving?: boolean;
  submitLabel?: string;
  showSaveDefault?: boolean;
  onCancel?: () => void;
  onSubmit: (values: AddressFormValues) => Promise<void>;
}

export function AddressForm({
  defaultName = '',
  defaultPhone = '',
  defaultCity = 'Bengaluru',
  saving = false,
  submitLabel = 'Save & Deliver Here',
  showSaveDefault = true,
  onCancel,
  onSubmit,
}: Props) {
  const [label, setLabel] = useState('Home');
  const [customLabel, setCustomLabel] = useState('');
  const [recipientName, setRecipientName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState(
    CITIES.includes(defaultCity as (typeof CITIES)[number]) ? defaultCity : 'Bengaluru'
  );
  const [pincode, setPincode] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (addressLine.trim().length < 4) {
      setError('Please enter your flat / house no. and street.');
      return;
    }
    if (pincode.trim() && !/^\d{6}$/.test(pincode.trim())) {
      setError('Pincode must be 6 digits.');
      return;
    }
    const finalLabel = label === 'Other' && customLabel.trim() ? customLabel.trim() : label;
    try {
      await onSubmit({
        label: finalLabel,
        recipient_name: recipientName.trim() || 'Guest',
        phone: digits,
        address_line: addressLine.trim(),
        landmark: landmark.trim() || null,
        city,
        pincode: pincode.trim() || null,
        is_default: isDefault,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save address.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {LABEL_PRESETS.map((preset) => {
          const Icon = preset.icon;
          const active = label === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setLabel(preset.id)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                active
                  ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3 w-3" />
              {preset.id}
            </button>
          );
        })}
      </div>

      {label === 'Other' && (
        <input
          type="text"
          value={customLabel}
          onChange={(e) => setCustomLabel(e.target.value)}
          placeholder="Custom label (e.g. Mom's House, Studio)"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
        />
      )}

      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          required
          value={recipientName}
          onChange={(e) => setRecipientName(e.target.value)}
          placeholder="Recipient name"
          aria-label="Recipient name"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
        />
        <input
          type="tel"
          required
          maxLength={10}
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          placeholder="10-digit phone"
          aria-label="Phone number"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums outline-none focus:border-[#FC8019] focus:bg-white"
        />
      </div>

      <input
        type="text"
        required
        value={addressLine}
        onChange={(e) => setAddressLine(e.target.value)}
        placeholder="Flat / House No., Building, Street, Area"
        aria-label="Street address"
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
      />

      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={landmark}
          onChange={(e) => setLandmark(e.target.value)}
          placeholder="Landmark (optional)"
          aria-label="Landmark"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
        />
        <input
          type="text"
          maxLength={6}
          inputMode="numeric"
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="Pincode (optional)"
          aria-label="Pincode"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums outline-none focus:border-[#FC8019] focus:bg-white"
        />
      </div>

      <select
        value={city}
        onChange={(e) => setCity(e.target.value)}
        aria-label="City"
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#FC8019] focus:bg-white"
      >
        {CITIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      {showSaveDefault && (
        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#FC8019]"
          />
          <span>Save as default for next orders</span>
        </label>
      )}

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#DC2626]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-slate-200 px-4 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#FC8019] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#E86D0A] disabled:opacity-50 cursor-pointer"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
