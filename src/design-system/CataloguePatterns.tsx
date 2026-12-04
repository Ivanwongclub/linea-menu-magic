import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark } from "lucide-react";
import buckle from "@/assets/products/belt-buckle.jpg";
import button from "@/assets/products/metal-button.jpg";
import zipper from "@/assets/products/metal-zipper.jpg";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const products = [
  { id: "BT-104", name: "Metal button", category: "Buttons", image: button, detail: "A four-hole button for tailored outerwear." },
  { id: "HW-250", name: "Belt buckle", category: "Hardware", image: buckle, detail: "A buckle with a 25 mm opening." },
  { id: "ZP-508", name: "Metal zipper", category: "Zippers", image: zipper, detail: "A metal zipper with a matching pull and tape." },
] as const;

export function Catalogue() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const searchInput = useRef<HTMLInputElement>(null);
  const result = products.filter((product) => (
    (category === "all" || product.category === category)
    && `${product.name} ${product.id}`.toLowerCase().includes(query.trim().toLowerCase())
  ));

  function clearFilters() {
    setQuery("");
    setCategory("all");
    searchInput.current?.focus();
  }

  return (
    <div className="grid gap-4">
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto]">
        <div className="grid gap-2">
          <Label htmlFor="gallery-catalogue-query">Search trims</Label>
          <Input id="gallery-catalogue-query" ref={searchInput} type="search" value={query} onChange={(event) => setQuery(event.target.value)} className="border-muted-foreground" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="gallery-catalogue-category">Product category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger id="gallery-catalogue-category" className="border-muted-foreground"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {products.map((product) => <SelectItem key={product.category} value={product.category}>{product.category}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" className="justify-self-start" onClick={clearFilters} disabled={!query && category === "all"}>Clear filters</Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {result.length === 0 ? "No trims match your filters." : `${result.length} ${result.length === 1 ? "trim" : "trims"}`}
      </p>
      {result.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-3">
          {result.map((product) => (
            <li key={product.id} className="min-w-0 border border-border">
              <img src={product.image} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
              <div className="grid gap-2 p-3">
                <h4 className="font-medium">{product.name}</h4>
                <p className="text-xs text-muted-foreground">{product.category} · {product.id}</p>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="ghost" className="h-8 justify-self-start px-0" aria-label={`View details for ${product.name.toLowerCase()}`}>View details</Button>
                  </DialogTrigger>
                  <DialogContent className="w-[calc(100%-2rem)] pr-10">
                    <DialogTitle>{product.name}</DialogTitle>
                    <DialogDescription>{product.detail}</DialogDescription>
                    <img src={product.image} alt={product.name} className="aspect-[4/3] w-full object-cover" />
                  </DialogContent>
                </Dialog>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SavedLibrary() {
  const [saved, setSaved] = useState<string[]>(["BT-104"]);
  return (
    <div>
      <p role="status" className="mb-3 text-sm text-muted-foreground">
        {saved.length === 0 ? "Your library is empty. Save a trim to get started." : `${saved.length} saved ${saved.length === 1 ? "trim" : "trims"}`}
      </p>
      <ul className="divide-y divide-border border border-border">
        {products.map(({ id, name, category }) => {
          const selected = saved.includes(id);
          return (
            <li key={id} className="flex items-center justify-between gap-3 p-3">
              <div>
                <h4 className="text-sm font-medium">{name}</h4>
                <p className="text-xs text-muted-foreground">{category} · {id}</p>
              </div>
              <Button
                variant={selected ? "default" : "outline"}
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label={`Save ${name.toLowerCase()}`}
                aria-pressed={selected}
                onClick={() => setSaved((items) => selected ? items.filter((item) => item !== id) : [...items, id])}
              >
                <Bookmark aria-hidden="true" className={selected ? "fill-current" : undefined} />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const adminStatuses = { "BT-104": "published", "HW-250": "draft", "ZP-508": "archived" } as const;

export function AdminCatalogue() {
  const [ascending, setAscending] = useState(true);
  const sort = ascending ? "ascending" : "descending";
  const rows = [...products].sort((a, b) => ascending ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  const SortIcon = ascending ? ArrowUp : ArrowDown;

  return (
    <Table>
      <TableCaption>Example catalogue records</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col" aria-sort={sort} className="px-2 sm:px-4">
            <Button variant="ghost" className="whitespace-normal px-1" onClick={() => setAscending((value) => !value)}>
              Product <SortIcon aria-hidden="true" />
            </Button>
          </TableHead>
          <TableHead scope="col" className="px-2 sm:px-4">SKU</TableHead>
          <TableHead scope="col" className="px-2 sm:px-4">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ id, name }) => (
          <TableRow key={id}>
            <TableCell className="p-2 font-medium sm:p-4">{name}</TableCell>
            <TableCell className="p-2 font-mono text-xs sm:p-4">{id}</TableCell>
            <TableCell className="p-2 sm:p-4"><Badge variant={adminStatuses[id]} className="capitalize">{adminStatuses[id]}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
