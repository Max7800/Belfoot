import Image from "next/image";

export default function AssociationFlag({ code, className = "" }) {
  return <Image
    src={`https://flagcdn.com/24x18/${code.toLowerCase()}.png`}
    alt=""
    width={24}
    height={18}
    unoptimized
    className={`inline-block shrink-0 rounded-sm object-contain ${className}`}
  />;
}
