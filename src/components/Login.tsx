import React from 'react';

const Login: React.FC = () => {
  const handleLogin = () => {
    window.location.href = '/auth/google';
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-md text-center">
        <h1 className="text-2xl font-bold mb-4">Controle de Pedidos STZ</h1>
        <p className="text-gray-600 mb-6">Faça login para continuar</p>
        <button
          onClick={handleLogin}
          className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition"
        >
          Entrar com Google
        </button>
      </div>
    </div>
  );
};

export default Login;
