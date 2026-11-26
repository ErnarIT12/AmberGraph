import type { MindNode } from '@/lib/api/studio';

function Branch({ nodes }: { nodes: MindNode[] }) {
  return (
    <ul className="flex flex-col gap-1.5 border-l-[0.5px] border-border pl-4">
      {nodes.map((node, i) => (
        <li key={i} className="text-body text-fg">
          {node.title}
          {node.children && node.children.length > 0 && (
            <div className="mt-1.5">
              <Branch nodes={node.children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The mind map as a nested list: the accessible twin of the drawing. */
export function Outline({ root }: { root: MindNode }) {
  return (
    <div className="mx-auto max-w-[68ch] px-6 py-6">
      <h3 className="mb-3 text-title3 text-fg">{root.title}</h3>
      {root.children && root.children.length > 0 && <Branch nodes={root.children} />}
    </div>
  );
}
