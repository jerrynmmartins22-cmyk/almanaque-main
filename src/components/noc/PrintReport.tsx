import React from "react";
import type { ClientData } from "@/types/olt";
import { cn } from "@/lib/utils";

interface PrintReportProps {
  clients: ClientData[];
  oltInfo?: { name: string; slot: number; pon: number };
}

export function PrintReport({ clients, oltInfo }: PrintReportProps) {
  // Group by street
  const groupedByStreet = clients.reduce(
    (acc, client) => {
      const street = client.street || "SEM RUA";
      if (!acc[street]) acc[street] = [];
      acc[street].push(client);
      return acc;
    },
    {} as Record<string, ClientData[]>,
  );

  const sortedStreets = Object.keys(groupedByStreet).sort();

  return (
    <div className="hidden print:block p-4 bg-white text-black font-sans text-[10pt]">
      <div className="flex justify-between items-center mb-6 border-b-2 border-black pb-2">
        <div>
          <h1 className="text-xl font-bold uppercase">Relatório de Campo - PON</h1>
          <p className="text-sm font-mono">
            {oltInfo
              ? `${oltInfo.name} | SLOT ${oltInfo.slot} | PON ${oltInfo.pon}`
              : "Informações da PON"}
          </p>
        </div>
        <div className="text-right text-xs">
          <p>Data: {new Date().toLocaleDateString("pt-BR")}</p>
          <p>Total ONUs: {clients.length}</p>
        </div>
      </div>

      <div className="space-y-6">
        {sortedStreets.map((street) => (
          <div key={street} className="break-inside-avoid">
            <h2 className="bg-zinc-100 px-2 py-1 font-bold text-xs border border-zinc-300 uppercase mb-1">
              Rua: {street} ({groupedByStreet[street].length})
            </h2>
            <table className="w-full border-collapse border border-zinc-400">
              <thead>
                <tr className="bg-zinc-50 text-[9pt] uppercase">
                  <th className="border border-zinc-400 px-1 py-1 text-center w-8">#</th>
                  <th className="border border-zinc-400 px-2 py-1 text-left">Nome do Cliente</th>
                  <th className="border border-zinc-400 px-2 py-1 text-left">Bairro</th>
                  <th className="border border-zinc-400 px-2 py-1 text-left w-32">PPPoE</th>
                  <th className="border border-zinc-400 px-2 py-1 text-left w-12 text-center">
                    Nº
                  </th>
                  <th className="border border-zinc-400 px-2 py-1 text-center w-16">RX ONU</th>
                  <th className="border border-zinc-400 px-2 py-1 text-center w-16">RX OLT</th>
                  <th className="border border-zinc-400 px-1 py-1 text-center w-12">DIF</th>
                </tr>
              </thead>
              <tbody>
                {groupedByStreet[street]
                  .sort((a, b) => (a.onuNumber || 0) - (b.onuNumber || 0))
                  .map((client) => (
                    <tr key={client.id} className="text-[9pt] border-b border-zinc-300">
                      <td className="border border-zinc-400 px-1 py-0.5 text-center font-bold">
                        {client.onuNumber}
                      </td>
                      <td className="border border-zinc-400 px-2 py-0.5 truncate max-w-[200px]">
                        <div className="font-bold">{client.clientName || "—"}</div>
                        {client.reference && (
                          <div className="text-[7pt] text-zinc-500 italic leading-tight">
                            {client.reference}
                          </div>
                        )}
                      </td>
                      <td className="border border-zinc-400 px-2 py-0.5 truncate max-w-[120px]">
                        {client.neighborhood || "—"}
                      </td>
                      <td className="border border-zinc-400 px-2 py-0.5 font-mono text-[8pt] truncate">
                        {client.ppoe || "—"}
                      </td>
                      <td className="border border-zinc-400 px-1 py-0.5 text-center">
                        {client.number || "—"}
                      </td>
                      <td
                        className={cn(
                          "border border-zinc-400 px-2 py-0.5 text-center font-mono font-bold",
                          client.onuRxPower < -27 ? "text-red-600" : "",
                        )}
                      >
                        {client.onuRxPower ? client.onuRxPower.toFixed(2) : "—"}
                      </td>
                      <td
                        className={cn(
                          "border border-zinc-400 px-2 py-0.5 text-center font-mono font-bold",
                          client.oltReceivePower < -27 ? "text-red-600" : "",
                        )}
                      >
                        {client.oltReceivePower ? client.oltReceivePower.toFixed(2) : "—"}
                      </td>
                      <td className="border border-zinc-400 px-1 py-0.5 text-center font-mono text-[8pt]">
                        {client.onuRxPower && client.oltReceivePower
                          ? Math.abs(client.onuRxPower - client.oltReceivePower).toFixed(1)
                          : "—"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      <div className="mt-8 pt-4 border-t border-zinc-300 text-[8pt] text-zinc-500 italic text-center">
        Relatório gerado automaticamente pelo Sistema NOC iMicro. Otimizado para impressão A4.
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
         @media print {
           @page {
             size: A4;
             margin: 1cm;
           }
           body * {
             visibility: hidden;
           }
           .print-visible, .print-visible * {
             visibility: visible;
           }
           .print-visible {
             position: absolute;
             left: 0;
             top: 0;
             width: 100%;
           }
           table { page-break-inside: auto; }
           tr { page-break-inside: avoid; page-break-after: auto; }
           thead { display: table-header-group; }
         }
       `,
        }}
      />
    </div>
  );
}
