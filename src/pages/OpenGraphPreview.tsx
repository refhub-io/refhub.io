import { Wordmark } from '@/components/branding/BrandMark';

export default function OpenGraphPreview() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted">
      {/* Capture this frame for the 1200 × 630 social preview. */}
      <div data-preview className="dark flex h-[630px] w-[1200px] shrink-0 items-center justify-between bg-background px-20 text-foreground">
        <div>
          <Wordmark className="text-4xl" />
          <h1 className="my-12 text-[74px] font-extrabold leading-[1.08] tracking-[-0.05em]">
            your research,<br />
            <span className="text-primary">organized.</span>
          </h1>
          <p className="font-mono text-2xl text-muted-foreground">// collect • link • share • cite</p>
        </div>
        <img src="/bibbi/reading.webp" width={464} height={464} alt="" className="rounded-[36%_46%_26%_32%]" />
      </div>
    </main>
  );
}
