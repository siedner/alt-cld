import React, { useState } from 'react';
import AltCldLogo from './AltCldLogo';
import { BRAND_BG } from '@/lib/logoPresets';
import ConnectAccount from './ConnectAccount';
import ThemeSwitch from './ThemeSwitch';

const SIGN_UP_URL = 'https://cloudinary.com/users/register_free';

const DIRECTIONS = {
  cloud_name: 'Your cloud name sits right beside the page title.',
  api_key: 'Any active row will do. If you make a new key, give it the Master Admin role so everything here works.',
  api_secret: 'Copy it from the same row as the key. Cloudinary may email you a code first, to check it is you.',
  done: 'That was the hard part. You can close the Cloudinary tab.',
};

// Puts a ring around the part of the page the focused box is asking for.
function Spot({ on, className = '', children }) {
  return (
    <span className={`cd-spot ${on ? 'cd-spot-on' : ''} ${className}`}>{children}</span>
  );
}

const Bar = ({ className = '' }) => <span className={`block h-2 rounded-full bg-fill-strong ${className}`} />;

// A sketch of Cloudinary's API Keys page: enough to recognise it, nothing more.
function KeysPageSketch({ field }) {
  return (
    <div aria-hidden="true" className="select-none overflow-hidden rounded-xl border border-line bg-background shadow-xl">
      <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
        {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 rounded-full bg-fill-strong" />)}
        <span className="ml-3 truncate text-2xs text-subtle">console.cloudinary.com, Settings, API Keys</span>
      </div>
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-lg font-semibold text-foreground">API Keys</span>
          <Spot on={field === 'cloud_name'} className="rounded-full bg-fill-strong px-3 py-1 text-xs text-foreground">
            Cloud name: <b className="font-semibold">your-cloud</b>
          </Spot>
        </div>
        <Bar className="mt-4 w-4/5" />
        <Bar className="mt-2 w-3/5" />
        <div className="mt-7 grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.15fr)_minmax(0,1.25fr)] items-center gap-x-4 text-xs">
          <span className="pb-3 text-subtle">Key name</span>
          <span className="pb-3 pl-2 text-subtle">API key</span>
          <span className="pb-3 pl-2 text-subtle">API secret</span>
          {[0, 1, 2].map((row) => (
            <React.Fragment key={row}>
              <span className="col-span-3 border-t border-line" />
              <span className="py-4"><Bar className={['w-3/4', 'w-1/2', 'w-2/3'][row]} /></span>
              {row === 0 ? (
                <>
                  <Spot on={field === 'api_key'} className="justify-self-start rounded-md px-2 py-1 font-mono text-foreground">123456789012345</Spot>
                  <Spot on={field === 'api_secret'} className="justify-self-start rounded-md px-2 py-1 font-mono tracking-tighter text-foreground">****************</Spot>
                </>
              ) : (
                <>
                  <span className="pl-2"><Bar className="w-4/5" /></span>
                  <span className="pl-2"><Bar className="w-11/12" /></span>
                </>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

// The first screen: no app around it yet, just the one thing it needs.
export default function Welcome({ onConnected, footer = null }) {
  const [field, setField] = useState('cloud_name');
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

  return (
    <main className="cd-scroll fixed inset-0 overflow-y-auto bg-frame text-foreground">
      <div className="mx-auto grid min-h-full max-w-6xl lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-14 lg:p-8">
        <section className="flex flex-col bg-background p-6 sm:p-10 lg:my-auto lg:rounded-2xl lg:border lg:border-line lg:p-9 lg:shadow-lg">
          <div className="mx-auto w-full max-w-md">
            <div className="flex items-center gap-2.5">
              <AltCldLogo bg={BRAND_BG} size={32} rounded={8} />
              <span className="text-base font-semibold">alt.cld</span>
              <span className="ml-auto flex items-center gap-1"><ThemeSwitch />{footer}</span>
            </div>
            <h1 className="mt-8 text-balance text-2xl font-semibold leading-tight tracking-tight">Connect your Cloudinary account</h1>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-muted-foreground">
              It takes three values, all on one page of your Cloudinary settings.
            </p>
            <ConnectAccount onConnected={onConnected} onProgress={setField} />
            <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-subtle">
              Your keys are saved {isLocal ? 'on this computer' : 'on your own server'} and only ever used to talk to Cloudinary. No account yet?{' '}
              <a href={SIGN_UP_URL} target="_blank" rel="noreferrer" className="font-medium text-brand underline underline-offset-2 hover:text-foreground">
                Create a free one
              </a>
            </p>
            <p className="mt-2 text-xs leading-relaxed text-subtle">
              alt.cld is an independent project, not affiliated with or endorsed by Cloudinary.
            </p>
          </div>
        </section>

        {/* The hints beside each box say the same in short, so small screens lose nothing */}
        <section className="hidden flex-col justify-center lg:flex">
          <KeysPageSketch field={field} />
          <p key={field} className="cd-reveal mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">{DIRECTIONS[field]}</p>
        </section>
      </div>
    </main>
  );
}
