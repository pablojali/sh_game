import { useEffect, useRef, useState, type FormEvent } from 'react';
import { feedbackAvailable, sendFeedback, type FeedbackKind } from '@/app/feedback/feedback';
import { useOnline, useSync } from '@/app/player/playerContext';
import { Button } from '@/components/common/Button';
import { useT } from '@/i18n/useT';
import styles from './FeedbackDialog.module.css';

const KINDS: FeedbackKind[] = ['bug', 'idea', 'other'];

/** The feedback form: what kind, the message, and an email for a reply if the player wants one. */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const online = useOnline();
  const user = useSync().user;
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    text.current?.focus();
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [onClose]);

  const available = feedbackAvailable();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setState('sending');
    sendFeedback({ kind, message, email }).then(
      () => setState('sent'),
      () => setState('failed'),
    );
  };

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="feedback-title" className={styles.title}>
          {t('feedback.title')}
        </h2>
        {state === 'sent' ? (
          <>
            <p className={styles.note}>{t('feedback.thanks')}</p>
            <div className={styles.actions}>
              <Button onClick={onClose}>{t('feedback.close')}</Button>
            </div>
          </>
        ) : (
          <form className={styles.form} onSubmit={submit}>
            <p className={styles.lead}>{t('feedback.lead')}</p>
            <div className={styles.kinds} role="radiogroup" aria-label={t('feedback.kind')}>
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                >
                  {t(`feedback.${k}`)}
                </button>
              ))}
            </div>
            <label>
              {t('feedback.message')}
              <textarea
                ref={text}
                required
                minLength={3}
                maxLength={4000}
                rows={4}
                placeholder={t('feedback.placeholder')}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <label>
              {t('feedback.email')}
              <input
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {!available && <p className={styles.small}>{t('feedback.unavailable')}</p>}
            {available && !online && <p className={styles.small}>{t('feedback.offline')}</p>}
            {state === 'failed' && <p className={styles.error}>{t('feedback.failed')}</p>}
            <div className={styles.actions}>
              <Button variant="ghost" onClick={onClose}>
                {t('feedback.close')}
              </Button>
              <Button
                type="submit"
                disabled={!available || !online || state === 'sending' || message.trim().length < 3}
              >
                {state === 'sending' ? t('feedback.sending') : t('feedback.send')}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
