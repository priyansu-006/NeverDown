import { useEffect, useState } from 'react';

interface Incident {
  id: string;
  title: string;
  status: string;
  created_at: string;
}

export default function IncidentList() {
  const [incidents, setIncidents] = useState<Incident[]>([]);

  // Fetch list of incidents
  const fetchIncidents = async () => {
    try {
      const res = await fetch('/api/v1/incidents');
      if (!res.ok) throw new Error('Failed to fetch incidents');
      const data = await res.json();
      setIncidents(data);
    } catch (e) {
      console.error(e);
    }
  };

  // Initial load & polling every 5 seconds
  useEffect(() => {
    fetchIncidents();
    const interval = setInterval(fetchIncidents, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="mt-8">
      <h3 className="text-2xl font-bold mb-4 text-black">Live Incident Feed</h3>
      {incidents.length === 0 ? (
        <p className="text-gray-500">No incidents yet.</p>
      ) : (
        <ul className="space-y-2">
          {incidents.map((inc) => (
            <li key={inc.id} className="p-4 border rounded bg-[#fafafa]">
              <div className="flex justify-between items-center">
                <span className="font-semibold text-lg text-black">{inc.title}</span>
                <span className={`px-2 py-1 rounded ${
                  inc.status === 'monitoring'
                    ? 'bg-yellow-100 text-yellow-800'
                    : inc.status === 'failed'
                    ? 'bg-red-100 text-red-800'
                    : 'bg-green-100 text-green-800'
                }`}> {inc.status} </span>
              </div>
              <p className="text-sm text-gray-600 mt-1">ID: {inc.id}</p>
              <p className="text-xs text-gray-500">Created: {new Date(inc.created_at).toLocaleString()}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
