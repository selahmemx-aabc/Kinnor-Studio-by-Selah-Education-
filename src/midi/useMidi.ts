import { useEffect, useRef, useState } from 'react';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

interface UseMidiOptions {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onSustainChange: (isPressed: boolean) => void;
}

export function useMidi({ onNoteOn, onNoteOff, onSustainChange }: UseMidiOptions) {
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<MidiDeviceInfo[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>('all');

  const callbacksRef = useRef({ onNoteOn, onNoteOff, onSustainChange });
  callbacksRef.current = { onNoteOn, onNoteOff, onSustainChange };

  const selectedIdRef = useRef(selectedInputId);
  selectedIdRef.current = selectedInputId;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      setIsSupported(false);
      return;
    }

    setIsSupported(true);
    let midiAccess: MIDIAccess | null = null;
    let disposed = false;

    const handleMidiMessage = (inputId: string, event: MIDIMessageEvent) => {
      if (selectedIdRef.current !== 'all' && selectedIdRef.current !== inputId) {
        return;
      }
      const data = event.data;
      if (!data || data.length < 2) return;

      const status = data[0] & 0xf0;
      const data1 = data[1];
      const data2 = data.length > 2 ? data[2] : 0;

      if (status === 0x90) {
        if (data2 > 0) {
          callbacksRef.current.onNoteOn(data1, data2 / 127);
        } else {
          callbacksRef.current.onNoteOff(data1);
        }
      } else if (status === 0x80) {
        callbacksRef.current.onNoteOff(data1);
      } else if (status === 0xb0 && data1 === 64) {
        // CC64 Sustain Pedal
        callbacksRef.current.onSustainChange(data2 >= 64);
      }
    };

    const syncInputs = (access: MIDIAccess) => {
      const list: MidiDeviceInfo[] = [];
      access.inputs.forEach((input) => {
        if (input.state === 'connected') {
          list.push({
            id: input.id,
            name: input.name || 'Controlador MIDI USB',
            manufacturer: input.manufacturer || '',
          });
          input.onmidimessage = (evt) => handleMidiMessage(input.id, evt);
        } else {
          input.onmidimessage = null;
        }
      });
      setInputs(list);
    };

    navigator
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        if (disposed) return;
        midiAccess = access;
        setPermissionError(null);
        syncInputs(access);
        access.onstatechange = () => {
          if (!disposed) {
            syncInputs(access);
          }
        };
      })
      .catch(() => {
        if (!disposed) {
          setPermissionError('Acceso MIDI bloqueado o no disponible');
        }
      });

    return () => {
      disposed = true;
      if (midiAccess) {
        midiAccess.onstatechange = null;
        midiAccess.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }
    };
  }, []);

  const activeDevices =
    selectedInputId === 'all'
      ? inputs
      : inputs.filter((d) => d.id === selectedInputId);

  return {
    isSupported,
    permissionError,
    inputs,
    selectedInputId,
    setSelectedInputId,
    isConnected: activeDevices.length > 0,
  };
}
