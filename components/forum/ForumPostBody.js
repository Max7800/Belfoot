import { formatForumPost } from "@/lib/forumFormatting";

export default function ForumPostBody({ body }) {
  return (
    <div
      className="space-y-3 break-words text-[15px] leading-7 text-content [&_a]:font-medium [&_a]:text-sky-400 [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:space-y-2 [&_blockquote]:rounded-r-xl [&_blockquote]:border-l-4 [&_blockquote]:border-sky-400/60 [&_blockquote]:bg-sky-400/[0.07] [&_blockquote]:px-4 [&_blockquote]:py-3 [&_h2]:pt-1 [&_h2]:text-xl [&_h2]:font-black [&_h3]:pt-1 [&_h3]:text-lg [&_h3]:font-bold [&_h4]:font-bold [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6 [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6"
      dangerouslySetInnerHTML={{ __html: formatForumPost(body) }}
    />
  );
}
